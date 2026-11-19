import Link from "next/link";

export default function ConsumerBackHome() {
  return <Link className="consumer-back-home" href="/home">
    <span aria-hidden="true">←</span>
    Back home
  </Link>;
}
