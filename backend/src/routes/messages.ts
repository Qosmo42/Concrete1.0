import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { requireAuth } from "../middleware/auth";
import { validateBody } from "../middleware/errorHandler";
import { sendSuccess } from "../utils/response";

const router = Router();

const createMessageSchema = z.object({
  content: z.string().trim().min(1, "Message cannot be empty").max(1500),
});

router.use(requireAuth);

router.get("/:roomId", async (req, res, next) => {
  try {
    const messages = await prisma.message.findMany({
      where: { roomId: req.params.roomId },
      orderBy: { createdAt: "asc" },
      take: 100,
      include: {
        sender: { select: { id: true, name: true, role: true, avatarUrl: true } },
      },
    });
    return sendSuccess(res, messages, "Messages retrieved");
  } catch (err) {
    return next(err);
  }
});

router.post(
  "/:roomId",
  validateBody(createMessageSchema),
  async (req, res, next) => {
    try {
      const { content } = req.body as z.infer<typeof createMessageSchema>;
      const message = await prisma.message.create({
        data: {
          roomId: req.params.roomId,
          senderId: req.user!.id,
          content,
        },
        include: {
          sender: { select: { id: true, name: true, role: true, avatarUrl: true } },
        },
      });
      return sendSuccess(res, message, "Message sent", 201);
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
