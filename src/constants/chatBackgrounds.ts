import { ChatBackgroundId } from '../types/chat.ts';

export interface ChatBackgroundOption {
  id: ChatBackgroundId;
  label: string;
  category: 'pattern' | 'solid';
  className: string;
}

export const CHAT_BACKGROUNDS: ChatBackgroundOption[] = [
  // Patterns
  {
    id: 'whatsapp-doodle',
    label: 'WhatsApp Doodle',
    category: 'pattern',
    className: 'chat-bg-whatsapp-doodle',
  },
  {
    id: 'dot-matrix',
    label: 'Dot Matrix',
    category: 'pattern',
    className: 'chat-bg-dot-matrix',
  },
  {
    id: 'grid-pattern',
    label: 'Grid Pattern',
    category: 'pattern',
    className: 'chat-bg-grid-pattern',
  },
  {
    id: 'emerald-grid',
    label: 'Emerald Grid',
    category: 'pattern',
    className: 'chat-bg-emerald-grid',
  },
  {
    id: 'diagonal-weave',
    label: 'Diagonal Weave',
    category: 'pattern',
    className: 'chat-bg-diagonal-weave',
  },
  // Solid Colors
  {
    id: 'default',
    label: 'Obsidian (Default)',
    category: 'solid',
    className: 'chat-bg-default',
  },
  {
    id: 'deep-forest',
    label: 'Deep Forest',
    category: 'solid',
    className: 'chat-bg-deep-forest',
  },
  {
    id: 'midnight-navy',
    label: 'Midnight Navy',
    category: 'solid',
    className: 'chat-bg-midnight-navy',
  },
  {
    id: 'warm-charcoal',
    label: 'Warm Charcoal',
    category: 'solid',
    className: 'chat-bg-warm-charcoal',
  },
];

export function getChatBackgroundClass(id: ChatBackgroundId): string {
  const found = CHAT_BACKGROUNDS.find((bg) => bg.id === id);
  return found ? found.className : 'chat-bg-default';
}
