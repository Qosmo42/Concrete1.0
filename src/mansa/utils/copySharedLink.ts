/** Copy a shared link, offering manual selection if browser permissions deny copying. */
export async function copySharedLink(url: string, label = "Copiez votre lien :"): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    window.prompt(label, url);
    return false;
  }
}