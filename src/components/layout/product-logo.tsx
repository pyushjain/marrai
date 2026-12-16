import Image from "next/image";
import Link from "next/link";
import { brandAssets } from "@/constants/homepage-copy";
export function ProductLogo() {
  return (
    <Link
      href="/"
      aria-label="Marrai home"
      className="flex h-10 w-[136px] shrink-0 items-center justify-center overflow-hidden rounded-md"
    >
      {/* Keep the brand's original alignment and crop only the SVG's outer padding. */}
      <Image
        src={brandAssets.logoPrimaryLight}
        width={212}
        height={59}
        alt=""
        className="h-auto max-w-none shrink-0 mix-blend-multiply brightness-[1.01]"
      />
    </Link>
  );
}
