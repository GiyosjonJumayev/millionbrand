import { notFound } from "next/navigation";

// Any path that matches no page shows the translated 404.
export default function CatchAll() {
  notFound();
}
