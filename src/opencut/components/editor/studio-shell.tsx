"use client";

import {
	ResizablePanelGroup,
	ResizablePanel,
	ResizableHandle,
} from "@/opencut/components/ui/resizable";
import { AssetsPanel } from "@/opencut/components/editor/panels/assets";
import { PropertiesPanel } from "@/opencut/components/editor/panels/properties";
import { Timeline } from "@/opencut/timeline/components";
import { PreviewPanel } from "@/opencut/preview/components";
import { EditorHeader } from "@/opencut/components/editor/editor-header";
import { StudioAgentPanel } from "@/opencut/agent/agent-panel";
import type { LibraryVideo, StudioPlan } from "@/lib/studio/types";
import { TooltipProvider } from "@/opencut/components/ui/tooltip";
import { Toaster } from "@/opencut/components/ui/sonner";
import { EditorProvider } from "@/opencut/components/providers/editor-provider";
import { MigrationDialog } from "@/opencut/project/components/migration-dialog";
import { usePanelStore } from "@/opencut/editor/panel-store";
import { usePasteMedia } from "@/opencut/media/use-paste-media";
import { useEffect, useMemo, useState } from "react";
import { useEditor } from "@/opencut/editor/use-editor";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/opencut/components/ui/button";
import {
	createPreviewOverlayControl,
	isPreviewOverlayVisible,
	mergePreviewOverlaySources,
} from "@/opencut/preview/overlays";
import { usePreviewStore } from "@/opencut/preview/preview-store";
import { getGuidePreviewOverlaySource } from "@/opencut/guides";
import {
	bookmarkNotesPreviewOverlay,
	getBookmarkPreviewOverlaySource,
} from "@/opencut/timeline/bookmarks/index";

export function StudioShell({ library, plan, planRequested }: { library: LibraryVideo[]; plan: StudioPlan | null; planRequested: boolean }) {
	return (
		<EditorProvider>
			<TooltipProvider>
			<Toaster />
			<div className="opencut-root bg-background flex h-full min-h-0 w-full flex-col overflow-hidden rounded-lg border">
				<DegradedRendererBanner />
				<EditorHeader />
				<div className="min-h-0 min-w-0 flex-1">
					<EditorLayout library={library} plan={plan} planRequested={planRequested} />
				</div>
				<MigrationDialog />
			</div>
			</TooltipProvider>
		</EditorProvider>
	);
}

/** True on phone-sized screens, where the side-by-side editor is replaced by one panel at a time. */
function useIsNarrow() {
	const [narrow, setNarrow] = useState(false);
	useEffect(() => {
		const query = window.matchMedia("(max-width: 767px)");
		const update = () => setNarrow(query.matches);
		update();
		query.addEventListener("change", update);
		return () => query.removeEventListener("change", update);
	}, []);
	return narrow;
}

const MOBILE_TABS = [
	{ id: "assistant", label: "Assistant" },
	{ id: "edit", label: "Edit" },
	{ id: "media", label: "Media" },
	{ id: "properties", label: "Adjust" },
] as const;
type MobileTab = (typeof MOBILE_TABS)[number]["id"];

function DegradedRendererBanner() {
	const isDegraded = useEditor((e) => e.renderer.isDegraded);
	const [dismissed, setDismissed] = useState(false);
	if (!isDegraded || dismissed) return null;

	return (
		<div className="bg-accent border-b h-9 flex items-center justify-center gap-2 text-xs text-muted-foreground">
			<span>For the best experience, open the Studio in Chrome.</span>
			<Button
				variant="text"
				size="icon"
				className="p-0 w-auto [&_svg]:size-3.5"
				onClick={() => setDismissed(true)}
				aria-label="Dismiss"
			>
				<HugeiconsIcon icon={Cancel01Icon} />
			</Button>
		</div>
	);
}

function EditorLayout({ library, plan, planRequested }: { library: LibraryVideo[]; plan: StudioPlan | null; planRequested: boolean }) {
	const [rightTab, setRightTab] = useState<"assistant" | "properties">("assistant");
	usePasteMedia();
	const { panels, setPanel } = usePanelStore();
	const activeScene = useEditor((editor) =>
		editor.scenes.getActiveSceneOrNull(),
	);
	const currentTime = useEditor((editor) => editor.playback.getCurrentTime());
	const activeGuide = usePreviewStore((state) => state.activeGuide);
	const overlays = usePreviewStore((state) => state.overlays);
	const setOverlayVisibility = usePreviewStore(
		(state) => state.setOverlayVisibility,
	);
	const showBookmarkNotes = isPreviewOverlayVisible({
		overlay: bookmarkNotesPreviewOverlay,
		overlays,
	});

	const overlaySource = useMemo(
		() =>
			mergePreviewOverlaySources({
				sources: [
					getGuidePreviewOverlaySource({
						guideId: activeGuide,
					}),
					activeScene
						? getBookmarkPreviewOverlaySource({
								bookmarks: activeScene.bookmarks,
								time: currentTime,
								isVisible: showBookmarkNotes,
							})
						: {
								definitions: [bookmarkNotesPreviewOverlay],
								instances: [],
							},
				],
			}),
		[activeGuide, activeScene, currentTime, showBookmarkNotes],
	);

	const narrow = useIsNarrow();
	const [mobileTab, setMobileTab] = useState<MobileTab>("assistant");

	const overlayControls = useMemo(
		() =>
			overlaySource.definitions.map((overlay) =>
				createPreviewOverlayControl({ overlay, overlays }),
			),
		[overlaySource.definitions, overlays],
	);

	if (narrow) {
		return (
			<div className="flex size-full min-h-0 flex-col">
				<div role="tablist" aria-label="Studio sections" className="flex shrink-0 gap-1 overflow-x-auto border-b p-1">
					{MOBILE_TABS.map((t) => (
						<button
							key={t.id}
							type="button"
							role="tab"
							aria-selected={mobileTab === t.id}
							onClick={() => setMobileTab(t.id)}
							className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm ${mobileTab === t.id ? "bg-primary text-primary-foreground font-medium" : "text-muted-foreground hover:bg-accent/50"}`}
						>
							{t.label}
						</button>
					))}
				</div>
				{/* Every section stays mounted so the conversation and the timeline survive switching tabs. */}
				<div className="min-h-0 flex-1">
					<div className={mobileTab === "assistant" ? "size-full" : "hidden"}>
						<StudioAgentPanel library={library} plan={plan} planRequested={planRequested} />
					</div>
					{/* Preview on top, timeline below: the two things you look at together while cutting. */}
					<div className={mobileTab === "edit" ? "flex size-full flex-col gap-2 p-2" : "hidden"}>
						<div className="min-h-0 flex-[5]">
							<PreviewPanel
								overlayControls={overlayControls}
								overlayInstances={overlaySource.instances}
								onOverlayVisibilityChange={setOverlayVisibility}
							/>
						</div>
						<div className="min-h-0 flex-[4] overflow-hidden">
							<Timeline />
						</div>
					</div>
					<div className={mobileTab === "media" ? "size-full p-2" : "hidden"}>
						<AssetsPanel />
					</div>
					<div className={mobileTab === "properties" ? "size-full p-2" : "hidden"}>
						<PropertiesPanel />
					</div>
				</div>
			</div>
		);
	}

	return (
		<ResizablePanelGroup
			direction="vertical"
			className="size-full gap-[0.18rem]"
			onLayout={(sizes) => {
				setPanel({
					panel: "mainContent",
					size: sizes[0] ?? panels.mainContent,
				});
				setPanel({
					panel: "timeline",
					size: sizes[1] ?? panels.timeline,
				});
			}}
		>
			<ResizablePanel
				defaultSize={panels.mainContent}
				minSize={30}
				maxSize={85}
				className="min-h-0"
			>
				<ResizablePanelGroup
					direction="horizontal"
					className="size-full gap-[0.19rem] px-3"
					onLayout={(sizes) => {
						setPanel({ panel: "tools", size: sizes[0] ?? panels.tools });
						setPanel({ panel: "preview", size: sizes[1] ?? panels.preview });
						setPanel({
							panel: "properties",
							size: sizes[2] ?? panels.properties,
						});
					}}
				>
					<ResizablePanel
						defaultSize={panels.tools}
						minSize={15}
						maxSize={40}
						className="min-w-0"
					>
						<AssetsPanel />
					</ResizablePanel>

					<ResizableHandle withHandle />

					<ResizablePanel
						defaultSize={panels.preview}
						minSize={30}
						className="min-h-0 min-w-0 flex-1"
					>
						<PreviewPanel
							overlayControls={overlayControls}
							overlayInstances={overlaySource.instances}
							onOverlayVisibilityChange={setOverlayVisibility}
						/>
					</ResizablePanel>

					<ResizableHandle withHandle />

					<ResizablePanel
						defaultSize={Math.max(panels.properties, 28)}
						minSize={22}
						maxSize={45}
						className="min-w-0"
					>
						<div className="flex size-full min-h-0 flex-col">
							<div role="tablist" aria-label="Side panel" className="flex shrink-0 gap-1 border-b p-1">
								{(["assistant", "properties"] as const).map((tab) => (
									<button
										key={tab}
										type="button"
										role="tab"
										aria-selected={rightTab === tab}
										onClick={() => setRightTab(tab)}
										className={`rounded-sm px-3 py-1 text-sm capitalize ${rightTab === tab ? "bg-accent font-medium" : "text-muted-foreground hover:bg-accent/50"}`}
									>
										{tab}
									</button>
								))}
							</div>
							<div className="min-h-0 flex-1">
								{/* Both stay mounted so the conversation survives a trip to Properties. */}
								<div className={rightTab === "assistant" ? "size-full" : "hidden"}>
									<StudioAgentPanel library={library} plan={plan} planRequested={planRequested} />
								</div>
								<div className={rightTab === "properties" ? "size-full" : "hidden"}>
									<PropertiesPanel />
								</div>
							</div>
						</div>
					</ResizablePanel>
				</ResizablePanelGroup>
			</ResizablePanel>

			<ResizableHandle withHandle />

			<ResizablePanel
				defaultSize={panels.timeline}
				minSize={15}
				maxSize={70}
				className="min-h-0 px-3 pb-3"
			>
				<Timeline />
			</ResizablePanel>
		</ResizablePanelGroup>
	);
}
