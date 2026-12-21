export default function Home() {
  return (
    <main style={{ margin: "18vh auto", width: "min(86%,42rem)" }}>
      <strong style={{ color: "#ad410d" }}>Genie by Twiggy</strong>
      <h1>Explore the menu</h1>
      <p>Browse the catalogue as JSON while we build the ordering interface.</p>
      <a
        style={{ color: "#17633d" }}
        href={
          (process.env.API_ORIGIN ?? "http://localhost:4000") +
          "/api/restaurants?is_open=true"
        }
      >
        View open restaurants →
      </a>
    </main>
  );
}
