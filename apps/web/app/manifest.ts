import type { MetadataRoute } from "next"

// Lets the app be added to a phone's home screen, which iPhones need before they allow push notifications.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Poketrack",
    short_name: "Poketrack",
    start_url: "/",
    display: "standalone",
    background_color: "#eef2f6",
    theme_color: "#14213d",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  }
}
