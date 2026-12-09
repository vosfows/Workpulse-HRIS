import { redirect } from "next/navigation";

export default function LegacyLeavesRedirectPage() {
  redirect("/requests?tab=leave");
}
