"use client";

import dynamic from "next/dynamic";

const DocumentWorkspace = dynamic(
  () => import("@/components/DocumentWorkspace"),
  { ssr: false },
);

export default function Home() {
  return <DocumentWorkspace />;
}
