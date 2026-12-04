/**
 * Every tool the Studio chat can run, in one list, so the chat can show them and tests can check each one has a handler.
 * Pure data. `prompt` is the text sent to the chat when the tool is picked.
 */
export type ToolGroup = 'build' | 'cut' | 'sound' | 'look' | 'text';

export interface StudioTool {
  id: string;
  group: ToolGroup;
  label: string;
  description: string;
  prompt: string;
  /** True when it needs the DeepSeek provider; false when it runs entirely in the browser. */
  needsAi: boolean;
  /** True when it needs clips on the timeline first. */
  needsClips: boolean;
}

export const TOOL_GROUPS: Record<ToolGroup, string> = {
  build: 'Build a video',
  cut: 'Cut and tighten',
  sound: 'Sound',
  look: 'Look and motion',
  text: 'Captions and text',
};

export const STUDIO_TOOLS: StudioTool[] = [
  { id: 'first_cut', group: 'build', label: 'First cut from my footage', description: 'Lays your imported clips out as a first edit.', prompt: 'Edit it for me', needsAi: false, needsClips: false },
  { id: 'reel', group: 'build', label: 'Fast 15s reel', description: 'A quick, energetic cut.', prompt: 'Fast 15s reel', needsAi: false, needsClips: false },
  { id: 'film', group: 'build', label: 'Calm cinematic film', description: 'Slower pacing for a calmer feel.', prompt: 'Calm cinematic film', needsAi: false, needsClips: false },
  { id: 'free_edit', group: 'build', label: 'Describe an edit', description: 'Type any edit in your own words; the AI planner proposes it.', prompt: '', needsAi: true, needsClips: true },
  { id: 'target_length', group: 'cut', label: 'Shorten to 30 seconds', description: 'Drops and trims clips from the end to fit a length.', prompt: 'Make it 30 seconds', needsAi: false, needsClips: true },
  { id: 'silences', group: 'cut', label: 'Remove silences', description: 'Cuts pauses longer than 0.8 seconds.', prompt: 'Remove silences', needsAi: false, needsClips: true },
  { id: 'fillers', group: 'cut', label: 'Remove the ums', description: 'Finds ums and uhs with a speech model in your browser.', prompt: 'Remove the ums', needsAi: false, needsClips: true },
  { id: 'balance', group: 'sound', label: 'Balance the audio', description: 'Evens out loudness between clips.', prompt: 'Balance the audio', needsAi: false, needsClips: true },
  { id: 'fade', group: 'look', label: 'Fade in and out', description: 'Fades from and to black.', prompt: 'Fade in and out', needsAi: false, needsClips: true },
  { id: 'zoom', group: 'look', label: 'Slow zoom in', description: 'A gentle push-in on the clip.', prompt: 'Slow zoom in', needsAi: false, needsClips: true },
  { id: 'look_cinematic', group: 'look', label: 'Cinematic look', description: 'Teal-and-orange style grade.', prompt: 'Cinematic look', needsAi: false, needsClips: true },
  { id: 'look_bw', group: 'look', label: 'Black and white', description: 'Removes the colour.', prompt: 'Black and white', needsAi: false, needsClips: true },
  { id: 'look_warm', group: 'look', label: 'Warm look', description: 'Golden, sunny tones.', prompt: 'Warm look', needsAi: false, needsClips: true },
  { id: 'captions', group: 'text', label: 'Captions from speech', description: 'Writes captions with a speech model in your browser.', prompt: 'Add captions from speech', needsAi: false, needsClips: true },
  { id: 'captions_bold', group: 'text', label: 'Big yellow captions', description: 'Bold yellow captions, 3 words at a time.', prompt: 'Add big yellow captions from speech, 3 words at a time', needsAi: false, needsClips: true },
];

export function toolsByGroup(): Array<{ group: ToolGroup; title: string; tools: StudioTool[] }> {
  return (Object.keys(TOOL_GROUPS) as ToolGroup[]).map((group) => ({ group, title: TOOL_GROUPS[group], tools: STUDIO_TOOLS.filter((t) => t.group === group) }));
}
