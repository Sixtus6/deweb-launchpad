/** Same rule as Launchpad._checkFolderName: 3-32 characters of a-z, 0-9 and "-", not starting or ending with "-". */
export const isValidFolder = (folder: string): boolean => /^[a-z0-9](?:[a-z0-9-]{1,30})[a-z0-9]$/.test(folder);
