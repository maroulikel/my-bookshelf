// Deleting a person's photos from the private covers bucket (used by remove-member and
// delete-account). Photos live under {user id}/…, including per-book subfolders.

// Deletes every file in the folder, 100 at a time. Returns how many were deleted.
// deno-lint-ignore no-explicit-any
export async function deleteFolder(admin: any, folder: string): Promise<number> {
  const paths = await listFolder(admin, folder);
  let deleted = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const { data, error } = await admin.storage.from('covers').remove(paths.slice(i, i + 100));
    if (error) throw error;
    deleted += data?.length || 0;
  }
  return deleted;
}

// All file paths under a folder in the covers bucket, going into subfolders.
// deno-lint-ignore no-explicit-any
async function listFolder(admin: any, folder: string): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await admin.storage.from('covers').list(folder, { limit: 1000, offset });
    if (error) throw error;
    for (const item of data || []) {
      const path = `${folder}/${item.name}`;
      if (item.id) out.push(path);              // a file
      else out.push(...await listFolder(admin, path)); // a folder
    }
    if (!data || data.length < 1000) break;
  }
  return out;
}
