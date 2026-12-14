/** Acquire permission only while the model and this tracking attempt are ready. */
export async function openTrackingCamera(
  loadModel: () => Promise<unknown>,
  isCurrent: () => boolean,
  acquire: () => Promise<MediaStream>,
) {
  await loadModel();
  if (!isCurrent()) return null;
  const stream = await acquire();
  if (isCurrent()) return stream;
  for (const track of stream.getTracks()) track.stop();
  return null;
}
