/**
 * The Studio stays alive while the creator visits other PBOS pages, so its imports, analysis and agent work keep going.
 * While it is parked out of sight, its global keyboard shortcuts and paste handler must not react to keys or pastes
 * meant for the page the creator is actually on. Plain module state, read at event time.
 */
let parked = false;

export const isStudioParked = (): boolean => parked;
export const setStudioParked = (value: boolean): void => {
	parked = value;
};
