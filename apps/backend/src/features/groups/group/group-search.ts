/** Case-insensitive "contains" pattern for a group-name search, with LIKE wildcards escaped. */
export function groupNameContains(term: string): string {
  return `%${term.replace(/[\\%_]/g, '\\$&')}%`;
}
