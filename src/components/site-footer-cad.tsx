import { cn } from "@/lib/utils"
import { SiteFooterInteractiveLogotype } from "@/components/site-footer-brand"
import { SOCIAL } from "@/features/portfolio/data/social-links"
import { USER } from "@/features/portfolio/data/user"

const SITE_TITLE = USER.displayName
const SITE_SUBTITLE = USER.jobTitle

export function SiteFooterCad() {
  const githubLink = SOCIAL.github
  const linkedinLink = SOCIAL.linkedin

  return (
    <footer className="max-w-screen overflow-x-clip px-2">
      <div className="mx-auto border-x border-x-line group-data-[layout=wide]/layout:container md:max-w-3xl">
        <div className="screen-line-top screen-line-bottom before:z-1">
          <div className="stripe-divider h-12" />
        </div>

        <div className="relative">
          <div className="screen-line-bottom flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3 text-sm">
            <span className="font-medium">{SITE_TITLE}</span>
            <span className="text-muted-foreground">{SITE_SUBTITLE}</span>
          </div>

          <dl className="grid grid-cols-2 gap-px bg-line font-mono md:grid-cols-4">
            <Field label="Built by">
              <FooterLink href={githubLink.href}>
                @{githubLink.handle}
              </FooterLink>
            </Field>

            <Field label="Location">{USER.address}</Field>

            <Field label="Social">
              <ul className="flex flex-col gap-1">
                <li>
                  <FooterLink href={githubLink.href}>GitHub</FooterLink>
                </li>
                <li>
                  <FooterLink href={linkedinLink.href}>LinkedIn</FooterLink>
                </li>
              </ul>
            </Field>

            <Field label="Portfolio">
              <div className="flex h-full flex-col justify-end gap-2">
                <span className="border-t border-line pt-2 font-sans text-sm/none font-medium tracking-wide uppercase">
                  {USER.displayName}
                </span>
              </div>
            </Field>
          </dl>
        </div>

        <div className="screen-line-top h-12" />
      </div>

      <SiteFooterInteractiveLogotype />

      <div className="h-(--fade-bottom-height)" />
      <div className="pb-[env(safe-area-inset-bottom,0)]" />
    </footer>
  )
}

function FooterLink({
  href,
  children,
}: {
  href: string
  children: React.ReactNode
}) {
  return (
    <a className="link-underline" href={href} target="_blank" rel="noopener">
      {children}
    </a>
  )
}

function Field({
  className,
  label,
  children,
}: {
  className?: string
  label: string
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1 bg-background px-4 py-3",
        className
      )}
    >
      <dt className="text-[0.625rem]/4 font-medium tracking-wider text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="flex-1 text-sm">{children}</dd>
    </div>
  )
}
