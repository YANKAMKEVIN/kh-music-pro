// Base de réponses de l'assistant d'aide (V40) : les trois lots réunis.
import { BASE } from './helpbot-kb-base';
import { EDIT } from './helpbot-kb-edit';
import { EXTRA } from './helpbot-kb-extra';
import { MIX } from './helpbot-kb-mix';
import { MORE } from './helpbot-kb-more';
import type { Topic } from './helpbot-types';

export const TOPICS: Topic[] = [...BASE, ...EDIT, ...MIX, ...MORE, ...EXTRA];
