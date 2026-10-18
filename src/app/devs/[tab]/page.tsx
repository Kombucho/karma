import { DevsView, TAB_KEYS, type Tab } from "../page";

export const revalidate = 300;
export const dynamicParams = false;

export function generateStaticParams() {
  return TAB_KEYS.map((tab) => ({ tab }));
}

export default async function DevsTab({ params }: { params: Promise<{ tab: string }> }) {
  const { tab } = await params;
  return <DevsView tab={tab as Tab} />;
}
