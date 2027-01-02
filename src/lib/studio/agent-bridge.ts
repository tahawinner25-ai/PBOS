/**
 * What each of the two PBOS agents knows about the other. Pure data and plain-keyword checks, shared by the main
 * Agent's prompt and the Studio chat so the two descriptions cannot drift apart.
 *
 * - The Studio agent edits the timeline in the creator's browser and cannot post, write to records or send anything.
 * - The main Agent works with the creator's records, drafts and posts (each action still needs the creator's Allow)
 *   and cannot touch the timeline; it can only plan an edit or a clip that the Studio or the Video page opens.
 */
import { cleanText } from './edit-proposal';
import { STUDIO_TOOLS, TOOL_GROUPS, type ToolGroup } from './tools-catalog';

/** What the main Agent can do for the creator, in the words the Studio shows. Each maps to real Agent tools. */
export const AGENT_ABILITIES: Array<{ id: string; label: string; tools: string[] }> = [
  { id: 'caption', label: 'Write a caption and hashtags', tools: ['write_draft'] },
  { id: 'post', label: 'Set up a private draft post for you to approve', tools: ['create_publish_draft'] },
  { id: 'hooks', label: 'Suggest hooks and titles', tools: ['add_hook_variants', 'create_idea'] },
  { id: 'script', label: 'Write a script', tools: ['write_script'] },
  { id: 'schedule', label: 'Plan when to post', tools: ['schedule_idea', 'get_overview'] },
  { id: 'clip', label: 'Suggest an AI clip', tools: ['plan_clip'] },
  { id: 'image', label: 'Make a picture', tools: ['generate_image'] },
];

const HANDOFF_MAX_WORDS = 25;

/** A short list of what the Studio can do on its own, for the Agent's prompt. */
export function studioAbilitiesForAgent(): string {
  const groups = (Object.keys(TOOL_GROUPS) as ToolGroup[]).map((g) => {
    const names = STUDIO_TOOLS.filter((t) => t.group === g).map((t) => t.label.toLowerCase());
    return `${TOOL_GROUPS[g]}: ${names.join('; ')}`;
  });
  return `${groups.join('. ')}. Also: change the frame shape (vertical, square, wide), mute or change volume, cut the first or last seconds, remove or move a clip, add a title, hook, outro or lower third with words the creator gives, change a clip's speed (slow motion, fast forward), add free CC0 music or a sound effect (found by search words when the creator applies it), and blur the picture for part of the video.`;
}

/**
 * Words that mean the creator wants something the main Agent does, not the editor: a caption, hashtags, a post,
 * a script, hook ideas or a schedule. Returns the note to hand over, or null. The note is plain words, never media.
 */
export function detectAgentRequest(text: string): { id: string; ask: string } | null {
  const t = cleanText(text);
  // Only a short, direct ask is handed over. Long pasted advice that merely mentions hashtags or posting is for the editor's AI.
  if (t.split(/\s+/).length > HANDOFF_MAX_WORDS) return null;
  if (/\b(captions?|subtitles?)\b/i.test(t) && /\b(from (the )?(speech|audio|voice)|on[- ]screen|burn|auto)\b/i.test(t)) return null; // that is the Studio's speech captions
  if (/\b(hashtags?|post (it|this|the video)|publish|upload (it|this|to)|schedule|when (should|to) (i )?post|best time to post)\b/i.test(t)) {
    if (/\b(hashtags?)\b/i.test(t) && !/\bpost\b/i.test(t)) return { id: 'caption', ask: 'Write a caption and hashtags for the video I just edited.' };
    return { id: /\b(schedule|when|best time)\b/i.test(t) ? 'schedule' : 'post', ask: 'Set up a private draft post for the video I just edited, with a caption and hashtags, for me to approve. Ask me which platform if you need to.' };
  }
  if (/\b(write|give|suggest|need|want)\b[^.]*\b(caption|description|title|hook|script)\b/i.test(t) || /\b(caption|title|hook)s? (ideas?|options?|for (it|this|the video))\b/i.test(t)) {
    if (/\bscript\b/i.test(t)) return { id: 'script', ask: 'Write a short script for the video I am editing.' };
    if (/\b(hooks?|titles?)\b/i.test(t)) return { id: 'hooks', ask: 'Suggest a few hook and title options for the video I just edited.' };
    return { id: 'caption', ask: 'Write a caption and hashtags for the video I just edited.' };
  }
  return null;
}
