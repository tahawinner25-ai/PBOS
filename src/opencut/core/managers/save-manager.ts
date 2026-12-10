import type { EditorCore } from "@/opencut/core";

export type SaveStatus = "saved" | "unsaved" | "saving" | "error";

/** After a failed save, wait this long before trying again (the browser may be out of space or offline from storage). */
const RETRY_AFTER_ERROR_MS = 5000;

type SaveManagerOptions = {
	debounceMs?: number;
};

export class SaveManager {
	private debounceMs: number;
	private isPaused = false;
	private isSaving = false;
	private hasPendingSave = false;
	private saveTimer: ReturnType<typeof setTimeout> | null = null;
	private unsubscribeHandlers: Array<() => void> = [];
	private status: SaveStatus = "saved";
	private statusListeners = new Set<(status: SaveStatus) => void>();

	constructor({
		editor,
		debounceMs = 800,
	}: {
		editor: EditorCore;
	} & SaveManagerOptions) {
		this.editor = editor;
		this.debounceMs = debounceMs;
	}

	private editor: EditorCore;

	start(): void {
		if (this.unsubscribeHandlers.length > 0) return;

		this.unsubscribeHandlers = [
			this.editor.scenes.subscribe(() => {
				this.markDirty();
			}),
			this.editor.timeline.subscribe(() => {
				this.markDirty();
			}),
		];
	}

	stop(): void {
		for (const unsubscribe of this.unsubscribeHandlers) {
			unsubscribe();
		}
		this.unsubscribeHandlers = [];
		this.clearTimer();
	}

	pause(): void {
		this.isPaused = true;
	}

	resume(): void {
		this.isPaused = false;
		if (this.hasPendingSave) {
			this.queueSave();
		}
	}

	markDirty({ force = false }: { force?: boolean } = {}): void {
		if (this.isPaused && !force) return;
		this.hasPendingSave = true;
		this.setStatus("unsaved");
		this.queueSave();
	}

	async flush(): Promise<void> {
		this.hasPendingSave = true;
		await this.saveNow();
	}

	getStatus(): SaveStatus {
		return this.status;
	}

	subscribeStatus(listener: (status: SaveStatus) => void): () => void {
		this.statusListeners.add(listener);
		return () => {
			this.statusListeners.delete(listener);
		};
	}

	private setStatus(next: SaveStatus): void {
		if (this.status === next) return;
		this.status = next;
		for (const listener of this.statusListeners) listener(next);
	}

	/** Saves right now if anything is waiting. Used when the creator leaves the page or the tab is hidden, so the last edits are never lost to the debounce. */
	async flushIfDirty(): Promise<void> {
		if (!this.hasPendingSave && !this.isSaving) return;
		await this.saveNow();
	}

	getIsDirty(): boolean {
		return this.hasPendingSave || this.isSaving;
	}

	private queueSave(): void {
		if (this.isSaving) return;
		if (this.saveTimer) {
			clearTimeout(this.saveTimer);
		}
		this.saveTimer = setTimeout(() => {
			void this.saveNow();
		}, this.debounceMs);
	}

	private async saveNow(): Promise<void> {
		if (this.isSaving) return;
		if (!this.hasPendingSave) return;

		const activeProject = this.editor.project.getActive();
		if (!activeProject) return;
		if (this.editor.project.getIsLoading()) return;
		if (this.editor.project.getMigrationState().isMigrating) return;

		this.isSaving = true;
		this.hasPendingSave = false;
		this.clearTimer();
		this.setStatus("saving");

		let saved = false;
		try {
			saved = (await this.editor.project.saveCurrentProject()) !== false;
		} catch {
			saved = false;
		} finally {
			this.isSaving = false;
			if (!saved) {
				// Keep the work marked as unsaved and try again shortly instead of pretending it is stored.
				this.hasPendingSave = true;
				this.setStatus("error");
				this.clearTimer();
				this.saveTimer = setTimeout(() => {
					void this.saveNow();
				}, RETRY_AFTER_ERROR_MS);
			} else if (this.hasPendingSave) {
				this.setStatus("unsaved");
				this.queueSave();
			} else {
				this.setStatus("saved");
			}
		}
	}

	private clearTimer(): void {
		if (!this.saveTimer) return;
		clearTimeout(this.saveTimer);
		this.saveTimer = null;
	}
}
