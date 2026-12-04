// The colour look applied to the whole finished frame, in preview and export. It is per tab and is changed only through
// SetLookCommand, so it joins the editor's undo and redo history. Looks are not saved in the project file.
import { lookFilter, type LookId } from "@/lib/studio/looks";
import { Command } from "@/opencut/commands/base-command";

let current: LookId | null = null;

export const getLook = (): LookId | null => current;
export const currentLookFilter = (): string => lookFilter(current);

export class SetLookCommand extends Command {
	private previous: LookId | null = null;

	constructor(private readonly next: LookId | null) {
		super();
	}

	execute() {
		this.previous = current;
		current = this.next;
		return undefined;
	}

	undo(): void {
		current = this.previous;
	}
}
