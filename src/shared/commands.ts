import type { LintelChoice, OutletId } from './types';

export type Command =
  | { type: 'move'; x: number; y: number }
  | { type: 'wait' }
  | { type: 'probe' }
  | { type: 'cut' }
  | { type: 'fill' }
  | { type: 'equip'; id: string }
  | { type: 'take'; id: string }
  | { type: 'stash' }
  | { type: 'drop'; id: string }
  | { type: 'reset' }
  | { type: 'sounding'; channel: OutletId }
  | { type: 'sounding-retract' }
  | { type: 'outlet-narrow'; channel: OutletId; narrowed: boolean }
  | { type: 'lintel-decide'; choice: LintelChoice; recordId?: string };

export function describe(command: Command): string {
  switch (command.type) {
    case 'move':
      return `走到 ${command.x},${command.y}`;
    case 'wait':
      return '等待一个潮时';
    case 'probe':
      return '细探当前格';
    case 'cut':
      return '切开淤塞';
    case 'fill':
      return '回填水道';
    case 'equip':
      return `装备 ${command.id}`;
    case 'take':
      return `装入 ${command.id}`;
    case 'stash':
      return '在营地卸货';
    case 'drop':
      return `放下 ${command.id}`;
    case 'reset':
      return '重开本次探险';
    case 'sounding':
      return `在${command.channel === 'east' ? '东口' : '西口'}测深并归档`;
    case 'sounding-retract':
      return '拔起测深杆';
    case 'outlet-narrow':
      return command.narrowed
        ? `收窄${command.channel === 'east' ? '东口' : '西口'}，壅高一格`
        : `拓宽${command.channel === 'east' ? '东口' : '西口'}`;
    case 'lintel-decide':
      return command.choice === 'move' ? '决定提前搬走门楣' : '决定把门楣留在原地';
  }
}
