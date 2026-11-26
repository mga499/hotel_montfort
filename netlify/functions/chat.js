const INSTRUCTIONS = `Colle ici tout le texte de la fiche de l'Hôtel Le Mont-Fort.`;

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return { statusCode: 405, body: "" };
  try {
    const { messages } = JSON.parse(event.body || "{}");
    const propres = (messages || []).slice(-10)
      .filter(m => ["user","assistant"].includes(m.role))
      .map(m => ({ role: m.role, content: String(m.content).slice(0, 1000) }));

    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-5-mini",
        messages: [{ role: "system", content: INSTRUCTIONS }, ...propres]
      })
    });
    const data = await r.json();
    const reponse = data.choices?.[0]?.message?.content;
    return { statusCode: 200, body: JSON.stringify({ reponse: reponse || null }) };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ reponse: null }) };
  }
};
