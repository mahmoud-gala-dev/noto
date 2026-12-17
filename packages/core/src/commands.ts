import type { EditorType } from '@noto/shared-types';

export type CommandScope = 'tab' | 'tabGroup' | 'editor' | 'selection' | 'media' | 'workspaceNode';

export interface TabCommandContext {
  tabId: string;
  documentId: string;
  groupId: string | null;
  pinned: boolean;
  dirty: boolean;
}
export interface TabGroupCommandContext {
  groupId: string;
  workspaceId: string | null;
  isDefault: boolean;
  tabCount: number;
}
export interface EditorCommandContext {
  documentId: string;
  editorType: EditorType;
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  /** Whether the caret is inside a table, which is what table actions need. */
  inTable: boolean;
}
export interface SelectionCommandContext extends EditorCommandContext {
  selectedText: string;
}
export interface MediaCommandContext {
  documentId: string;
  attachmentId: string;
  mimeType: string;
}
export interface WorkspaceNodeCommandContext {
  nodeId: string;
  nodeKind: 'workspace' | 'folder' | 'document';
  parentId: string | null;
}

export interface CommandContextMap {
  tab: TabCommandContext;
  tabGroup: TabGroupCommandContext;
  editor: EditorCommandContext;
  selection: SelectionCommandContext;
  media: MediaCommandContext;
  workspaceNode: WorkspaceNodeCommandContext;
}

/**
 * One definition per action, referenced by the menu, the keyboard map and the
 * toolbar. Menus never own behaviour: they render ids and call run().
 */
export interface CommandDefinition<S extends CommandScope = CommandScope> {
  readonly id: string;
  readonly scope: S;
  readonly titleKey: string;
  readonly icon?: string;
  readonly shortcut?: string;
  readonly danger?: boolean;
  /**
   * The id of the menu item this command belongs under. A grouped command is
   * not drawn at the top of the menu: it is a child of that item, which is how
   * a long right-click menu stays short without losing an action.
   */
  readonly group?: string;
  enabled(ctx: CommandContextMap[S]): boolean;
  disabledReason?(ctx: CommandContextMap[S]): string;
  run(ctx: CommandContextMap[S]): void | Promise<void>;
  children?(ctx: CommandContextMap[S]): readonly string[];
}

export type AnyCommandDefinition = CommandDefinition<CommandScope>;
