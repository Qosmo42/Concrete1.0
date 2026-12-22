import { useEffect } from "react";
import { ButtonLink } from "../ui/Button.tsx";
import { Page } from "../ui/Surface.tsx";

export function NotFoundPage() {
  useEffect(() => {
    document.title = "Page not found · Cally";
  }, []);
  return (
    <Page width="narrow">
      <div className="page-intro">
        <h1>There is nothing at this address</h1>
        <p>If a friend sent you a link, check that you copied all of it.</p>
        <ButtonLink href="/">Go to the home page</ButtonLink>
      </div>
    </Page>
  );
}
