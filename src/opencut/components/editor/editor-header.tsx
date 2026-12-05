"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { CommandIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "../ui/button";
import { ExportButton } from "./export-button";
import { DeleteProjectDialog } from "@/opencut/project/components/delete-project-dialog";
import { ShortcutsDialog } from "@/opencut/actions/components/shortcuts-dialog";
import { useEditor } from "@/opencut/editor/use-editor";
import { cn } from "@/opencut/utils/ui";

/** The Studio's own bar: the project name, shortcuts, start over and export. PBOS supplies the navigation around it. */
export function EditorHeader({ storageKey = "pbos.studio.project" }: { storageKey?: string }) {
	const editor = useEditor();
	const activeProject = useEditor((e) => e.project.getActive());
	const [dialog, setDialog] = useState<"delete" | "shortcuts" | null>(null);

	const startOver = async () => {
		try {
			await editor.project.deleteProjects({ ids: [activeProject.metadata.id] });
			try { window.localStorage.removeItem(storageKey); } catch { /* nothing to forget */ }
			window.location.reload();
		} catch (error) {
			toast.error("Could not start over", { description: error instanceof Error ? error.message : "Please try again" });
		} finally {
			setDialog(null);
		}
	};

	return (
		<header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3">
			<EditableProjectName />
			<nav className="flex shrink-0 items-center gap-1 sm:gap-2" aria-label="Studio actions">
				<Button variant="ghost" size="sm" className="hidden sm:inline-flex" onClick={() => setDialog("shortcuts")}>
					<HugeiconsIcon icon={CommandIcon} className="size-4" />
					Shortcuts
				</Button>
				<Button variant="ghost" size="sm" onClick={() => setDialog("delete")}>
					Start over
				</Button>
				<div data-studio-export>
					<ExportButton />
				</div>
			</nav>
			<DeleteProjectDialog
				isOpen={dialog === "delete"}
				onOpenChange={(open) => setDialog(open ? "delete" : null)}
				onConfirm={startOver}
				projectNames={[activeProject?.metadata.name || ""]}
			/>
			<ShortcutsDialog isOpen={dialog === "shortcuts"} onOpenChange={(open) => setDialog(open ? "shortcuts" : null)} />
		</header>
	);
}

function EditableProjectName() {
	const editor = useEditor();
	const activeProject = useEditor((e) => e.project.getActive());
	const [isEditing, setIsEditing] = useState(false);
	const inputRef = useRef<HTMLInputElement>(null);
	const originalNameRef = useRef("");

	const projectName = activeProject?.metadata.name || "";

	const startEditing = () => {
		if (isEditing) return;
		originalNameRef.current = projectName;
		setIsEditing(true);

		requestAnimationFrame(() => {
			inputRef.current?.select();
		});
	};

	const saveEdit = async () => {
		if (!inputRef.current || !activeProject) return;
		const newName = inputRef.current.value.trim();
		setIsEditing(false);

		if (!newName) {
			inputRef.current.value = originalNameRef.current;
			return;
		}

		if (newName !== originalNameRef.current) {
			try {
				await editor.project.renameProject({
					id: activeProject.metadata.id,
					name: newName,
				});
			} catch (error) {
				toast.error("Failed to rename project", {
					description:
						error instanceof Error ? error.message : "Please try again",
				});
			}
		}
	};

	const handleKeyDown = (event: React.KeyboardEvent) => {
		if (event.key === "Enter") {
			event.preventDefault();
			inputRef.current?.blur();
		} else if (event.key === "Escape") {
			event.preventDefault();
			if (inputRef.current) {
				inputRef.current.value = originalNameRef.current;
				inputRef.current.setSelectionRange(0, 0);
			}
			setIsEditing(false);
			inputRef.current?.blur();
		}
	};

	return (
		<input
			ref={inputRef}
			type="text"
			defaultValue={projectName}
			readOnly={!isEditing}
			onClick={startEditing}
			onBlur={saveEdit}
			onKeyDown={handleKeyDown}
			style={{ fieldSizing: "content" }}
			className={cn(
				"min-w-0 max-w-[40vw] truncate text-[0.9rem] h-8 px-2 py-1 rounded-sm bg-transparent outline-none cursor-pointer hover:bg-accent hover:text-accent-foreground",
				isEditing && "ring-1 ring-ring cursor-text hover:bg-transparent",
			)}
		/>
	);
}
