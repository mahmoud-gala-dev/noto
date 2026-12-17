import type { CommandDefinition, CommandScope, CommandContextMap } from './commands.js';

export interface ResolvedMenuItem {
  id: string;
  titleKey: string;
  icon?: string;
  shortcut?: string;
  danger?: boolean;
  disabled: boolean;
  disabledReason?: string;
  children: ResolvedMenuItem[];
}

/**
 * One registry for every right-click menu, toolbar button and keyboard shortcut.
 * A menu never owns behaviour: it resolves ids to definitions and calls run().
 */
export class CommandRegistry {
  private readonly commands = new Map<string, CommandDefinition<CommandScope>>();

  register<S extends CommandScope>(command: CommandDefinition<S>): this {
    if (this.commands.has(command.id)) throw new Error(`duplicate command id: ${command.id}`);
    this.commands.set(command.id, command as unknown as CommandDefinition<CommandScope>);
    return this;
  }

  get(id: string): CommandDefinition<CommandScope> | undefined {
    return this.commands.get(id);
  }

  ids(): string[] {
    return [...this.commands.keys()].sort();
  }

  forScope(scope: CommandScope): CommandDefinition<CommandScope>[] {
    return [...this.commands.values()].filter((command) => command.scope === scope);
  }

  resolve<S extends CommandScope>(id: string, ctx: CommandContextMap[S]): ResolvedMenuItem | null {
    const command = this.commands.get(id);
    if (!command) return null;
    const enabled = command.enabled(ctx as never);
    return {
      id: command.id,
      titleKey: command.titleKey,
      icon: command.icon,
      shortcut: command.shortcut,
      danger: command.danger,
      disabled: !enabled,
      disabledReason: enabled ? undefined : command.disabledReason?.(ctx as never),
      children: (command.children?.(ctx as never) ?? [])
        .map((childId) => this.resolve(childId, ctx))
        .filter((item): item is ResolvedMenuItem => item !== null),
    };
  }

  /**
   * The menu for a scope: every registered command, resolved against the
   * context. A command that names a group is not drawn at the top; it becomes a
   * child of the item with that id, after the children that item declares.
   */
  menu<S extends CommandScope>(scope: S, ctx: CommandContextMap[S]): ResolvedMenuItem[] {
    const commands = this.forScope(scope);
    const grouped = new Map<string, CommandDefinition<CommandScope>[]>();
    for (const command of commands) {
      if (!command.group) continue;
      const list = grouped.get(command.group) ?? [];
      list.push(command);
      grouped.set(command.group, list);
    }
    return commands
      .filter((command) => !command.group)
      .map((command) => {
        const item = this.resolve(command.id, ctx);
        if (!item) return null;
        const extra = (grouped.get(command.id) ?? [])
          .map((child) => this.resolve(child.id, ctx))
          .filter((child): child is ResolvedMenuItem => child !== null);
        return extra.length > 0 ? { ...item, children: [...item.children, ...extra] } : item;
      })
      .filter((item): item is ResolvedMenuItem => item !== null);
  }

  run<S extends CommandScope>(id: string, ctx: CommandContextMap[S]): void | Promise<void> {
    const command = this.commands.get(id);
    if (!command) throw new Error(`unknown command: ${id}`);
    if (!command.enabled(ctx as never)) return;
    return command.run(ctx as never);
  }
}

/** Flattens a menu for keyboard navigation, skipping separators and disabled items. */
export function menuItemIds(items: readonly ResolvedMenuItem[]): string[] {
  return items.filter((item) => !item.disabled && item.children.length === 0).map((item) => item.id);
}
