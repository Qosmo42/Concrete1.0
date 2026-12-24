import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireRadioOwner } from "./radio-access-middleware";
import { driveInput } from "./drive";

export const buildMyDrive = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((data: unknown) => driveInput.parse(data))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { buildOwnerDrive, readWebDriveQueue } = await import("./drive.server");
    const result = await buildOwnerDrive(context.supabase, context.userId, data);
    return { ...result, queue: result.drive_ids.length ? await readWebDriveQueue(context.supabase, context.userId) : [] };
  });