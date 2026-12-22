import Image from "next/image";
import Link from "next/link";
import type { ContentItem } from "@/lib/membership-types";
import { getMemberById } from "@/lib/membership";
import {
  BookOpenIcon,
  ClockIcon,
  CrownIcon,
  FileTextIcon,
  LockIcon,
  UnlockIcon,
  VideoIcon,
} from "./icons";

interface ContentCardProps {
  item: ContentItem;
  unlocked: boolean;
}

export function ContentCard({ item, unlocked }: ContentCardProps) {
  const author = getMemberById(item.authorId);

  const typeLabel =
    item.type === "video"
      ? "Video"
      : item.type === "template"
        ? "Template"
        : "Artikel";

  const TypeIcon =
    item.type === "video"
      ? VideoIcon
      : item.type === "template"
        ? FileTextIcon
        : BookOpenIcon;

  return (
    <Link
      href={`/konten/${item.slug}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card transition-all hover:border-primary/40 hover:shadow-md"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
        <Image
          src={item.cover}
          alt={item.title}
          width={640}
          height={400}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div className="absolute top-3 left-3 flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-background/90 px-2.5 py-1 text-[11px] font-medium text-foreground backdrop-blur-sm">
            <TypeIcon width={12} height={12} />
            {typeLabel}
          </span>
        </div>
        <div className="absolute top-3 right-3">
          {item.access === "pro" ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-pro/30 bg-pro-surface/95 px-2.5 py-1 text-[11px] font-semibold text-pro backdrop-blur-sm">
              {unlocked ? (
                <UnlockIcon width={12} height={12} />
              ) : (
                <LockIcon width={12} height={12} />
              )}
              {unlocked ? "Terbuka" : "Pro"}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success-surface/95 px-2.5 py-1 text-[11px] font-semibold text-success backdrop-blur-sm">
              Gratis
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="font-medium text-primary">{item.category}</span>
          <span className="inline-flex items-center gap-1">
            <ClockIcon width={12} height={12} />
            {item.durationOrReadTime}
          </span>
        </div>

        <h3 className="mt-2.5 text-base font-semibold leading-snug text-foreground transition-colors group-hover:text-primary">
          {item.title}
        </h3>
        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
          {item.excerpt}
        </p>

        <div className="mt-auto flex items-center justify-between gap-3 border-t border-border/70 pt-4 text-xs">
          {author ? (
            <div className="flex items-center gap-2">
              <Image
                src={author.avatar}
                alt={author.name}
                width={24}
                height={24}
                className="h-6 w-6 rounded-full object-cover"
              />
              <span className="font-medium text-foreground">{author.name}</span>
            </div>
          ) : (
            <span className="text-muted-foreground">Tim Redaksi</span>
          )}
          {item.access === "pro" && !unlocked && (
            <span className="inline-flex items-center gap-1 font-medium text-pro">
              <CrownIcon width={12} height={12} />
              Pratinjau
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
