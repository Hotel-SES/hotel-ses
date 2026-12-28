import type { Metadata } from "next";
import { DirectoryTab } from "./tabs";

export const metadata: Metadata = { title: "Personnel" };

export default function StaffDirectoryPage() {
  return <DirectoryTab />;
}
