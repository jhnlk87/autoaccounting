import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { resolveProvider } from "@/lib/ai/settings";
import { extractDocument } from "@/lib/pipeline/extract";
import { mimeFor, storeFile } from "@/lib/storage";

/**
 * Reads a training document without saving it as a real document. Used by the
 * training screen where a human checks whether the agent understood a case.
 */
export async function POST(request: Request) {
  return withUser(async (user) => {
    const provider = await resolveProvider(user.id);
    if (!provider) {
      return NextResponse.json(
        { error: "Ingen AI-modell är inställd. Lägg till en under Inställningar först." },
        { status: 400 },
      );
    }

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Ingen fil laddades upp" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileName = form.get("fileName")?.toString() || file.name || "training.pdf";
    const mimeType = form.get("mimeType")?.toString() || file.type || mimeFor(fileName);

    const stored = await storeFile(`training-${fileName}`, buffer, mimeType);
    const outcome = await extractDocument({
      userId: user.id,
      provider,
      filePath: stored.path,
      mimeType,
      fileName,
    });

    return NextResponse.json({
      extraction: outcome.extraction,
      knowledgeUsed: outcome.knowledgeUsed.map((k) => ({
        id: k.id,
        title: k.title,
        kind: k.kind,
      })),
    });
  });
}
