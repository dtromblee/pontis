import type { CompiledToken, Story } from '../../content/schema';

export type StoryChallenge = Extract<Story['steps'][number], { challenge: unknown }>['challenge'];

export interface CompiledStoryLine {
  speaker: string;
  t: string;
  en: string;
  hints: Record<string, string>;
  tokens: CompiledToken[];
  kcs: string[];
  audio?: string;
}

export type CompiledStoryStep = { line: CompiledStoryLine } | { challenge: StoryChallenge };

export interface CompiledStory extends Omit<Story, 'steps'> {
  steps: CompiledStoryStep[];
}
