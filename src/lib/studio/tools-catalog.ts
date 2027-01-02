/**
 * Every tool the Studio chat can run, in one list, so the chat can show them and tests can check each one has a handler.
 * Pure data. `prompt` is the text sent to the chat when the tool is picked.
 */
export type ToolGroup = 'build' | 'cut' | 'frame' | 'sound' | 'look' | 'text';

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
  /** For tools that need the creator's own words (empty prompt): the sentence put in the message box to finish. */
  example?: string;
}

export const TOOL_GROUPS: Record<ToolGroup, string> = {
  build: 'Build a video',
  cut: 'Cut and tighten',
  frame: 'Frame and order',
  sound: 'Sound',
  look: 'Look and motion',
  text: 'Captions and text',
};

export const STUDIO_TOOLS: StudioTool[] = [
  { id: 'first_cut', group: 'build', label: 'First cut from my footage', description: 'Lays your imported clips out as a first edit.', prompt: 'Edit it for me', needsAi: false, needsClips: false },
  { id: 'reel', group: 'build', label: 'Fast 15s reel', description: 'A quick, energetic cut.', prompt: 'Fast 15s reel', needsAi: false, needsClips: false },
  { id: 'film', group: 'build', label: 'Calm cinematic film', description: 'Slower pacing for a calmer feel.', prompt: 'Calm cinematic film', needsAi: false, needsClips: false },
  { id: 'free_edit', group: 'build', label: 'Describe an edit', description: 'Type any edit in your own words; the AI planner proposes it.', prompt: '', needsAi: true, needsClips: true },
  { id: 'short', group: 'build', label: 'Make it a Short', description: 'Vertical, vivid colour, a slow push-in and fades, as one plan.', prompt: 'Make it a Short', needsAi: false, needsClips: true },
  { id: 'target_length', group: 'cut', label: 'Shorten to 30 seconds', description: 'Drops and trims clips from the end to fit a length.', prompt: 'Make it 30 seconds', needsAi: false, needsClips: true },
  { id: 'silences', group: 'cut', label: 'Remove silences', description: 'Cuts pauses longer than 0.8 seconds.', prompt: 'Remove silences', needsAi: false, needsClips: true },
  { id: 'fillers', group: 'cut', label: 'Remove the ums', description: 'Finds ums and uhs with a speech model in your browser.', prompt: 'Remove the ums', needsAi: false, needsClips: true },
  { id: 'cut_first', group: 'cut', label: 'Cut the first seconds', description: 'Drops the start of the video, for example a slow intro.', prompt: '', needsAi: false, needsClips: true, example: 'Cut the first 3 seconds' },
  { id: 'cut_last', group: 'cut', label: 'Cut the last seconds', description: 'Drops the end of the video.', prompt: '', needsAi: false, needsClips: true, example: 'Cut the last 2 seconds' },
  { id: 'keep_first', group: 'cut', label: 'Keep only the first seconds', description: 'Keeps a number of seconds from the start and cuts the rest.', prompt: '', needsAi: false, needsClips: true, example: 'Keep only the first 15 seconds' },
  { id: 'remove_clip', group: 'cut', label: 'Remove a clip', description: 'Takes one clip out by its number.', prompt: '', needsAi: false, needsClips: true, example: 'Remove clip 2' },
  { id: 'vertical', group: 'frame', label: 'Make it vertical (9:16)', description: 'For Reels, Shorts and TikTok.', prompt: 'Make it vertical', needsAi: false, needsClips: true },
  { id: 'square', group: 'frame', label: 'Make it square (1:1)', description: 'For feed posts.', prompt: 'Make it square', needsAi: false, needsClips: true },
  { id: 'wide', group: 'frame', label: 'Make it wide (16:9)', description: 'For YouTube and the web.', prompt: 'Make it wide 16:9', needsAi: false, needsClips: true },
  { id: 'reverse', group: 'frame', label: 'Reverse the clip order', description: 'Plays the clips last to first.', prompt: 'Reverse the order of the clips', needsAi: false, needsClips: true },
  { id: 'move_clip', group: 'frame', label: 'Move a clip', description: 'Puts one clip at the start or the end.', prompt: '', needsAi: false, needsClips: true, example: 'Move clip 3 to the start' },
  { id: 'mute', group: 'sound', label: 'Mute the video', description: 'Silences the original audio.', prompt: 'Mute the video', needsAi: false, needsClips: true },
  { id: 'volume_down', group: 'sound', label: 'Turn the volume down', description: 'Sets the original audio to 50%.', prompt: 'Turn the volume down', needsAi: false, needsClips: true },
  { id: 'balance', group: 'sound', label: 'Balance the audio', description: 'Evens out loudness between clips.', prompt: 'Balance the audio', needsAi: false, needsClips: true },
  { id: 'slow_motion', group: 'look', label: 'Slow motion', description: 'Plays the video at half speed. The voice keeps its pitch.', prompt: 'Slow motion', needsAi: false, needsClips: true },
  { id: 'speed_up', group: 'look', label: 'Speed up', description: 'Plays the video faster. Say the speed, for example "2x speed", or a clip number.', prompt: '', needsAi: false, needsClips: true, example: 'Speed up clip 2 to 2x' },
  { id: 'add_music', group: 'look', label: 'Add background music', description: 'Finds free music (no credit needed) and puts it quietly under the video. Say a style, for example "calm lofi".', prompt: '', needsAi: false, needsClips: true, example: 'Add calm lofi music' },
  { id: 'add_sfx', group: 'look', label: 'Add a sound effect', description: 'Finds a free sound effect. Say what and when, for example "whoosh at 3 seconds".', prompt: '', needsAi: false, needsClips: true, example: 'Add a whoosh sound at 3 seconds' },
  { id: 'blur', group: 'look', label: 'Blur', description: 'Softens the whole picture. Say when, for example "blur the first 3 seconds".', prompt: '', needsAi: false, needsClips: true, example: 'Blur the first 3 seconds' },
  { id: 'fade', group: 'look', label: 'Fade in and out', description: 'Fades from and to black.', prompt: 'Fade in and out', needsAi: false, needsClips: true },
  { id: 'zoom', group: 'look', label: 'Slow zoom in', description: 'A gentle push-in on the clip.', prompt: 'Slow zoom in', needsAi: false, needsClips: true },
  { id: 'look_cinematic', group: 'look', label: 'Cinematic look', description: 'Teal-and-orange style grade.', prompt: 'Cinematic look', needsAi: false, needsClips: true },
  { id: 'look_bw', group: 'look', label: 'Black and white', description: 'Removes the colour.', prompt: 'Black and white', needsAi: false, needsClips: true },
  { id: 'look_vintage', group: 'look', label: 'Vintage look', description: 'Faded sepia film feel.', prompt: 'Vintage look', needsAi: false, needsClips: true },
  { id: 'look_vivid', group: 'look', label: 'Vivid look', description: 'Punchy, saturated colour.', prompt: 'Vivid look', needsAi: false, needsClips: true },
  { id: 'look_cool', group: 'look', label: 'Cool look', description: 'Crisp, blue-leaning tones.', prompt: 'Cool look', needsAi: false, needsClips: true },
  { id: 'look_faded', group: 'look', label: 'Faded look', description: 'Soft, washed-out colour.', prompt: 'Faded look', needsAi: false, needsClips: true },
  { id: 'look_contrast', group: 'look', label: 'High contrast look', description: 'Deep shadows, bright highlights.', prompt: 'High contrast look', needsAi: false, needsClips: true },
  { id: 'look_none', group: 'look', label: 'Remove the look', description: 'Back to the original colours.', prompt: 'Remove the colour look', needsAi: false, needsClips: true },
  { id: 'look_warm', group: 'look', label: 'Warm look', description: 'Golden, sunny tones.', prompt: 'Warm look', needsAi: false, needsClips: true },
  { id: 'title', group: 'text', label: 'Add a title', description: 'Large text over the first 3 seconds, with the words you give.', prompt: '', needsAi: false, needsClips: true, example: 'Add a title saying "Summer in Lisbon"' },
  { id: 'hook', group: 'text', label: 'Add a hook', description: 'Bold yellow text at the top for the first 2.5 seconds.', prompt: '', needsAi: false, needsClips: true, example: 'Add a hook saying "Wait for it"' },
  { id: 'outro', group: 'text', label: 'Add a closing line', description: 'Text over the last 3 seconds, such as a call to action.', prompt: '', needsAi: false, needsClips: true, example: 'Add an outro saying "Follow for more"' },
  { id: 'lower_third', group: 'text', label: 'Add a name tag', description: 'Small text at the bottom near the start.', prompt: '', needsAi: false, needsClips: true, example: 'Add a lower third saying "Sara, host"' },
  { id: 'captions', group: 'text', label: 'Captions from speech', description: 'Writes captions with a speech model in your browser.', prompt: 'Add captions from speech', needsAi: false, needsClips: true },
  { id: 'captions_bold', group: 'text', label: 'Big yellow captions', description: 'Bold yellow captions, 3 words at a time.', prompt: 'Add big yellow captions from speech, 3 words at a time', needsAi: false, needsClips: true },
];

export function toolsByGroup(): Array<{ group: ToolGroup; title: string; tools: StudioTool[] }> {
  return (Object.keys(TOOL_GROUPS) as ToolGroup[]).map((group) => ({ group, title: TOOL_GROUPS[group], tools: STUDIO_TOOLS.filter((t) => t.group === group) }));
}
