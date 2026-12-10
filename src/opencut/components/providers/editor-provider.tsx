"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react-oc";
import { EditorCore } from "@/opencut/core";
import { useEditor } from "@/opencut/editor/use-editor";
import { useKeybindingsListener } from "@/opencut/actions/use-keybindings";
import { useKeybindingsStore } from "@/opencut/actions/keybindings-store";
import { useTimelineStore } from "@/opencut/timeline/timeline-store";
import { useEditorActions } from "@/opencut/actions/use-editor-actions";
import { loadFontAtlas } from "@/opencut/fonts/google-fonts";
import {
	initializeGpuRenderer,
	isGpuAvailable,
} from "@/opencut/services/renderer/gpu-renderer";

interface EditorProviderProps {
	/** Browser-storage key that remembers which project this creator was editing. */
	storageKey?: string;
	children: React.ReactNode;
}

const readStoredId = (key: string) => {
	try { return window.localStorage.getItem(key); } catch { return null; }
};
const writeStoredId = (key: string, id: string) => {
	try { window.localStorage.setItem(key, id); } catch { /* private mode: the project just will not be remembered */ }
};

/**
 * PBOS has one Studio per creator, so there are no project URLs: the provider reopens the last project
 * (or starts a new one) and keeps its id in this browser.
 */
export function EditorProvider({ storageKey = "pbos.studio.project", children }: EditorProviderProps) {
	const activeProject = useEditor((e) => e.project.getActiveOrNull());
	const [isLoading, setIsLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const { setLoadingProject } = useKeybindingsStore();

	useEffect(() => {
		setLoadingProject(isLoading);
	}, [isLoading, setLoadingProject]);

	useEffect(() => {
		let cancelled = false;
		const editor = EditorCore.getInstance();

		const loadProject = async () => {
			try {
				setIsLoading(true);
				await initializeGpuRenderer();
				editor.renderer.setDegraded(!isGpuAvailable());
				const storedId = readStoredId(storageKey);
				if (storedId) {
					await editor.project.loadProject({ id: storedId });
				} else {
					const newId = await editor.project.createNewProject({ name: "My Studio project" });
					writeStoredId(storageKey, newId);
				}

				if (cancelled) return;

				setIsLoading(false);
				loadFontAtlas();
			} catch (err) {
				if (cancelled) return;

				const isNotFound =
					err instanceof Error &&
					(err.message.includes("not found") ||
						err.message.includes("does not exist"));

				if (isNotFound) {
					try {
						const newProjectId = await editor.project.createNewProject({
							name: "My Studio project",
						});
						writeStoredId(storageKey, newProjectId);
						if (cancelled) return;
						setIsLoading(false);
					} catch (_createErr) {
						setError("Failed to create project");
						setIsLoading(false);
					}
				} else {
					const wasmPanic = (window as Window & { __wasmPanic?: string })
						.__wasmPanic;
					if (wasmPanic) {
						delete (window as Window & { __wasmPanic?: string }).__wasmPanic;
						setError(wasmPanic);
					} else {
						setError(
							err instanceof Error ? err.message : "Failed to load project",
						);
					}
					setIsLoading(false);
				}
			}
		};

		loadProject();

		return () => {
			cancelled = true;
		};
	}, [storageKey]);

	if (error) {
		return (
			<div className="bg-background flex h-full w-full items-center justify-center">
				<div className="flex flex-col items-center gap-4">
					<p className="text-destructive text-sm">{error}</p>
				</div>
			</div>
		);
	}

	if (isLoading) {
		return (
			<div className="bg-background flex h-full w-full items-center justify-center">
				<div className="flex flex-col items-center gap-4">
					<Loader2 className="text-muted-foreground size-8 animate-spin" />
					<p className="text-muted-foreground text-sm">Loading project...</p>
				</div>
			</div>
		);
	}

	if (!activeProject) {
		return (
			<div className="bg-background flex h-full w-full items-center justify-center">
				<div className="flex flex-col items-center gap-4">
					<Loader2 className="text-muted-foreground size-8 animate-spin" />
					<p className="text-muted-foreground text-sm">Exiting project...</p>
				</div>
			</div>
		);
	}

	return (
		<>
			<EditorRuntimeBindings />
			{children}
		</>
	);
}

function EditorRuntimeBindings() {
	const editor = useEditor();
	const rippleEditingEnabled = useTimelineStore(
		(state) => state.rippleEditingEnabled,
	);

	useEffect(() => {
		editor.command.isRippleEnabled = rippleEditingEnabled;
	}, [editor, rippleEditingEnabled]);

	// Save the moment the creator leaves: tab hidden, page closed, or navigating to another PBOS page (unmount).
	// Also ask the browser not to evict the stored project and media when it is short on space.
	useEffect(() => {
		const flush = () => {
			void editor.save.flushIfDirty();
		};
		const onVisibility = () => {
			if (document.visibilityState === "hidden") flush();
		};
		document.addEventListener("visibilitychange", onVisibility);
		window.addEventListener("pagehide", flush);
		try {
			void navigator.storage?.persist?.();
		} catch {
			/* not supported: the project is still saved, just evictable */
		}
		return () => {
			document.removeEventListener("visibilitychange", onVisibility);
			window.removeEventListener("pagehide", flush);
			flush();
		};
	}, [editor]);

	useEffect(() => {
		const handleBeforeUnload = (event: BeforeUnloadEvent) => {
			if (!editor.save.getIsDirty()) return;
			event.preventDefault();
			(event as unknown as { returnValue: string }).returnValue = "";
		};

		window.addEventListener("beforeunload", handleBeforeUnload);
		return () => window.removeEventListener("beforeunload", handleBeforeUnload);
	}, [editor]);

	useEditorActions();
	useKeybindingsListener();
	return null;
}
