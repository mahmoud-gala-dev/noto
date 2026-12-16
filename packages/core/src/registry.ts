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

  /** The menu for a scope: every registered command, resolved against the context. */
  menu<S extends CommandScope>(scope: S, ctx: CommandContextMap[S]): ResolvedMenuItem[] {
    return this.forScope(scope)
      .map((command) => this.resolve(command.id, ctx))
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
