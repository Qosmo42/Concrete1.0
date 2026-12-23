import { createFileRoute, Link } from "@tanstack/react-router";
import { HomeLayout } from "fumadocs-ui/layouts/home";

import { baseOptions } from "@/lib/layout.shared";

export const Route = createFileRoute("/")({
  component: Home,
});

function Home() {
  return (
    <HomeLayout {...baseOptions()}>
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <h1 className="mb-2 text-2xl font-semibold">Oneport GTM 工程文档</h1>
        <p className="text-fd-muted-foreground mb-6 text-sm">
          架构决策、技术栈说明与开发指南
        </p>
        <Link
          className="bg-fd-primary text-fd-primary-foreground mx-auto rounded-lg px-3 py-2 text-sm font-medium"
          params={{
            _splat: "",
          }}
          to="/docs/$"
        >
          打开文档
        </Link>
      </div>
    </HomeLayout>
  );
}
