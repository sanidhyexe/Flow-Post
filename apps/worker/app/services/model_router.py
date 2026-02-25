import json
import os
import re

from anthropic import AsyncAnthropic
from openai import AsyncOpenAI

from app.models.schema import WaterfallOutput


ANTHROPIC_MODEL = os.getenv("ANTHROPIC_TECH_MODEL", "claude-3-5-sonnet-latest")
OPENAI_HOOK_MODEL = os.getenv("OPENAI_HOOK_MODEL", "gpt-4o")


class ModelRouter:
    def __init__(self) -> None:
        self.anthropic_key = os.getenv("ANTHROPIC_API_KEY")
        self.openai_key = os.getenv("OPENAI_API_KEY")
        self.anthropic = AsyncAnthropic(api_key=self.anthropic_key) if self.anthropic_key else None
        self.openai = AsyncOpenAI(api_key=self.openai_key) if self.openai_key else None

    async def technical_extraction(self, content: str) -> str:
        if not self.anthropic:
            return content

        try:
            response = await self.anthropic.messages.create(
                model=ANTHROPIC_MODEL,
                max_tokens=1800,
                temperature=0.2,
                system=(
                    "You are extracting clean technical markdown. Preserve code blocks,"
                    " keep headings, and remove noise. Return markdown only."
                ),
                messages=[{"role": "user", "content": content}],
            )
        except Exception:
            return content

        return _anthropic_text(response) or content

    async def social_hook_generation(
        self,
        extracted_markdown: str,
        style_preset: str | None = None,
        audience: str | None = None,
        length: str | None = None,
        source_url: str | None = None,
    ) -> WaterfallOutput:
        if not self.openai:
            return _build_mock_output(extracted_markdown, style_preset, audience, length, source_url)

        prompt = _build_openai_prompt(extracted_markdown, style_preset, audience, length, source_url)

        try:
            response = await self.openai.chat.completions.create(
                model=OPENAI_HOOK_MODEL,
                response_format={"type": "json_object"},
                temperature=0.4,
                messages=[
                    {"role": "system", "content": "Return only valid JSON."},
                    {"role": "user", "content": prompt},
                ],
            )
            message = response.choices[0].message.content or "{}"
            payload = json.loads(message)
            return WaterfallOutput.model_validate(payload)
        except Exception:
            return _build_mock_output(extracted_markdown, style_preset, audience, length, source_url)


def _build_openai_prompt(
    extracted_markdown: str,
    style_preset: str | None,
    audience: str | None,
    length: str | None,
    source_url: str | None,
) -> str:
    url = source_url or _extract_first_url(extracted_markdown) or ""
    style = _normalize_style(style_preset)
    target_audience = _normalize_audience(audience)
    length_setting = _normalize_length(length)

    return (
        "Generate a social media waterfall from the markdown below.\n\n"
        "Return JSON with this schema:\n"
        "{\n"
        "  \"linkedin_carousel\": [{\"text\": string, \"image_prompt\": string}],\n"
        "  \"twitter_thread\": [string],\n"
        "  \"newsletter_summary\": string\n"
        "}\n\n"
        f"Style preset: {style}\n"
        f"Audience: {target_audience}\n"
        f"Length: {length_setting}\n"
        f"Source URL: {url or 'n/a'}\n\n"
        "Rules:\n"
        "- Preserve code blocks in the newsletter summary if present.\n"
        "- Keep each twitter thread entry <= 280 chars.\n"
        "- Provide 4-8 LinkedIn slides depending on length.\n"
        "- Keep outputs concise and production-ready.\n\n"
        "Markdown:\n"
        f"{extracted_markdown}"
    )


def _build_mock_output(
    extracted_markdown: str,
    style_preset: str | None,
    audience: str | None,
    length: str | None,
    source_url: str | None,
) -> WaterfallOutput:
    cleaned, code_blocks = _extract_code_blocks(extracted_markdown)
    sections, title = _parse_sections(cleaned)
    url = source_url or _extract_first_url(extracted_markdown)
    style = _normalize_style(style_preset)
    target_audience = _normalize_audience(audience)
    length_setting = _normalize_length(length)

    if not sections:
        return WaterfallOutput(
            linkedin_carousel=[
                {
                    "text": cleaned.strip()[:500] or "FlowPost summary placeholder",
                    "image_prompt": "Futuristic technical overview",
                }
            ],
            twitter_thread=["Check out this technical content!"],
            newsletter_summary="## Technical Content Summary\n\nNo content found.",
        )

    project_title = title or sections[0]["title"] or "Project"
    scored = _score_sections(sections)
    selected = _select_sections(scored)
    bullets = _collect_bullets(selected, limit=12)
    summary = _build_summary(selected, fallback=project_title)

    carousel = _build_linkedin_carousel(
        project_title,
        selected,
        bullets,
        url,
        style,
        target_audience,
        length_setting,
    )
    thread = _build_twitter_thread(project_title, summary, selected, url, style, target_audience, length_setting)
    newsletter = _build_newsletter(
        project_title,
        summary,
        selected,
        bullets,
        code_blocks,
        url,
        style,
        target_audience,
        length_setting,
    )

    return WaterfallOutput(
        linkedin_carousel=carousel,
        twitter_thread=thread,
        newsletter_summary=newsletter,
    )


def _anthropic_text(response: object) -> str:
    content = getattr(response, "content", None)
    if not content:
        return ""
    parts: list[str] = []
    for item in content:
        text = getattr(item, "text", None)
        if text:
            parts.append(text)
    return "\n".join(parts).strip()


def _extract_code_blocks(text: str) -> tuple[str, list[str]]:
    pattern = re.compile(r"```[\s\S]*?```", re.MULTILINE)
    code_blocks: list[str] = []

    def replacer(match: re.Match[str]) -> str:
        code_blocks.append(match.group(0))
        return f"[[CODE_BLOCK_{len(code_blocks) - 1}]]"

    cleaned = pattern.sub(replacer, text)
    return cleaned, code_blocks


def _parse_sections(text: str) -> tuple[list[dict], str | None]:
    sections: list[dict] = []
    current = {"title": "", "body": [], "bullets": [], "code_blocks": []}
    title: str | None = None

    for raw in text.splitlines():
        line = raw.rstrip()
        heading = re.match(r"^(#{1,3})\s+(.*)$", line)
        if heading:
            if current["title"] or current["body"] or current["bullets"] or current["code_blocks"]:
                sections.append(current)
            level = len(heading.group(1))
            heading_text = heading.group(2).strip()
            if level == 1 and not title:
                title = heading_text
            current = {"title": heading_text, "body": [], "bullets": [], "code_blocks": []}
            continue

        placeholder = re.match(r"\[\[CODE_BLOCK_(\d+)\]\]", line.strip())
        if placeholder:
            current["code_blocks"].append(line.strip())
            continue

        bullet = re.match(r"^\s*(?:-|\*|\d+\.)\s+(.*)$", line)
        if bullet:
            current["bullets"].append(bullet.group(1).strip())
            continue

        if line.strip():
            current["body"].append(line.strip())

    if current["title"] or current["body"] or current["bullets"] or current["code_blocks"]:
        sections.append(current)

    return sections, title


def _score_sections(sections: list[dict]) -> list[dict]:
    keywords = ["feature", "install", "usage", "api", "example", "benchmark", "quickstart", "docs"]
    scored: list[dict] = []

    for section in sections:
        text = " ".join([section["title"], *section["body"], *section["bullets"]]).lower()
        score = 0
        for keyword in keywords:
            if keyword in text:
                score += 2
        score += min(6, len(section["bullets"]))

        word_count = len(text.split())
        if word_count:
            score += max(0, 80 - word_count) / 20

        section["_score"] = score
        scored.append(section)

    return scored


def _select_sections(sections: list[dict]) -> list[dict]:
    if not sections:
        return []
    ordered = sorted(sections, key=lambda item: item.get("_score", 0), reverse=True)
    target = min(8, max(6, len(ordered)))
    return ordered[:target]


def _collect_bullets(sections: list[dict], limit: int) -> list[str]:
    bullets: list[str] = []
    for section in sections:
        for item in section["bullets"]:
            if len(bullets) >= limit:
                return bullets
            bullets.append(item)
    return bullets


def _build_summary(sections: list[dict], fallback: str) -> str:
    for section in sections:
        if section["body"]:
            return section["body"][0]
        if section["bullets"]:
            return section["bullets"][0]
    return f"{fallback} overview and highlights."


def _hook_templates(title: str, bullet_count: int, style: str, audience: str) -> list[str]:
    if style == "devrel":
        hooks = [
            f"Developer note: {title} in {bullet_count} bullets",
            f"Why developers care about {title}:",
            f"Docs-first build with {title}.",
        ]
    elif style == "product":
        hooks = [
            f"Launching {title}: {bullet_count} highlights",
            f"Product update: {title} just shipped:",
            f"Stop doing it the old way. Try {title}.",
        ]
    else:
        hooks = [
            f"{title} in {bullet_count} bullets",
            f"Why {title} matters:",
            f"Ship faster with {title}.",
        ]

    if audience == "pm":
        return [f"{hook} (for PMs)" for hook in hooks]
    if audience == "founders":
        return [f"{hook} (for founders)" for hook in hooks]
    return hooks


def _cta_templates(url: str | None, style: str, audience: str) -> list[str]:
    if style == "devrel":
        ctas = ["Read the docs", "Try the examples"]
    elif style == "product":
        ctas = ["Explore the launch", "Share feedback"]
    else:
        ctas = ["Star the repo", "Contributions welcome"]

    if audience == "pm":
        ctas.insert(0, "Map this to your roadmap")
    if audience == "founders":
        ctas.insert(0, "Adopt it in your stack")

    if url:
        ctas.insert(0, f"Docs: {url}")
    return ctas


def _image_prompt_for(section: dict) -> str:
    mapping = {
        "database": "Futuristic database cluster with neon glow",
        "api": "API gateway with glowing request streams",
        "cli": "Command line interface on a holographic terminal",
        "install": "Package installation dashboard with progress arcs",
        "usage": "Developer workflow with code and dashboards",
        "deploy": "Cloud deployment schematic with data flows",
        "security": "Shielded vault with circuitry",
    }
    text = " ".join([section["title"], *section["body"], *section["bullets"]]).lower()
    for key, prompt in mapping.items():
        if key in text:
            return prompt
    return "Futuristic UI panel with data streams"


def _build_linkedin_carousel(
    title: str,
    sections: list[dict],
    bullets: list[str],
    url: str | None,
    style: str,
    audience: str,
    length_setting: str,
) -> list[dict]:
    settings = _length_settings(length_setting)
    hook_options = _hook_templates(title, len(bullets) or 3, style, audience)
    ctas = _cta_templates(url, style, audience)
    slides: list[dict] = []

    intro_bullets = bullets[:3] if bullets else []
    intro_text = f"{hook_options[0]}\n\n{_build_summary(sections, title)}"
    if intro_bullets:
        intro_text += "\n\nHighlights:\n" + "\n".join(f"- {item}" for item in intro_bullets)

    slides.append({"text": intro_text[:900], "image_prompt": "Holographic product overview"})

    seen_titles: set[str] = set()
    for section in sections[: settings["section_count"]]:
        section_bullets = section["bullets"][: settings["bullet_per_slide"]]
        body_lines = section["body"][:2]
        cleaned_title = _clean_section_title(section["title"].strip() or "Section")
        title_key = cleaned_title.lower().strip()
        if title_key in seen_titles:
            continue
        seen_titles.add(title_key)
        lines = [cleaned_title]
        if body_lines:
            lines.append(" ".join(body_lines))
        if section_bullets:
            lines.extend([f"- {item}" for item in section_bullets])
        slide_text = "\n".join(lines)
        slides.append({"text": slide_text[:900], "image_prompt": _image_prompt_for(section)})

    slides.append({"text": f"Next steps:\n- {ctas[0]}\n- {ctas[-1]}", "image_prompt": "Glowing call to action"})
    return slides


def _build_twitter_thread(
    title: str,
    summary: str,
    sections: list[dict],
    url: str | None,
    style: str,
    audience: str,
    length_setting: str,
) -> list[str]:
    settings = _length_settings(length_setting)
    hook = _hook_templates(title, _count_bullets(sections), style, audience)[1]
    tweets: list[str] = []
    tweets.append(_trim_tweet(hook, soft_limit=240))
    tweets.append(_trim_tweet(f"{title}: {summary}", soft_limit=240))

    bullet_lines: list[str] = []
    for section in sections:
        bullet_lines.extend(section["bullets"])
    for bullet in bullet_lines[: settings["tweet_bullets"]]:
        tweets.append(_trim_tweet(f"- {bullet}", soft_limit=240))

    cta = _cta_templates(url, style, audience)[0]
    if url:
        cta = f"{cta}"
    tweets.append(_trim_tweet(cta, soft_limit=240))
    return tweets[: settings["tweet_count"]]


def _build_newsletter(
    title: str,
    summary: str,
    sections: list[dict],
    bullets: list[str],
    code_blocks: list[str],
    url: str | None,
    style: str,
    audience: str,
    length_setting: str,
) -> str:
    settings = _length_settings(length_setting)
    lines: list[str] = []
    subtitle = "Brief" if style == "founder" else "Update" if style == "product" else "Notes"
    lines.append(f"## {title} {subtitle}")
    lines.append("")
    lines.append("## TL;DR")
    for item in bullets[: settings["newsletter_bullets"]]:
        lines.append(f"- {item}")
    lines.append("")
    lines.append("## What it is")
    lines.append(summary)
    lines.append("")
    lines.append("## Why it matters")
    for section in sections[:3]:
        if section["title"]:
            lines.append(f"- {_clean_section_title(section['title'])}")
    lines.append("")
    lines.append("## Quick Start")
    if code_blocks:
        for block in code_blocks[: settings["newsletter_code_blocks"]]:
            lines.append(block)
    else:
        quick = bullets[:3] or ["Review the README", "Check the docs", "Run the examples"]
        for item in quick:
            lines.append(f"- {item}")
    lines.append("")
    lines.append("## Resources")
    if url:
        lines.append(f"- {url}")
    lines.append(f"- {_cta_templates(url, style, audience)[-1]}")
    lines.append("")
    lines.append("---")
    lines.append("Generated by FlowPost")

    return "\n".join(lines)


def _extract_first_url(text: str) -> str | None:
    match = re.search(r"https?://\S+", text)
    return match.group(0) if match else None


def _clean_section_title(title: str) -> str:
    cleaned = re.sub(r"^(phase|step)\s*\d+\s*[:\-–]\s*", "", title.strip(), flags=re.IGNORECASE)
    cleaned = re.sub(r"^(phase|step)\s*\d+\s*$", "", cleaned, flags=re.IGNORECASE)
    return cleaned.strip() or title.strip()


def _count_bullets(sections: list[dict]) -> int:
    return sum(len(section["bullets"]) for section in sections)


def _trim_tweet(text: str, soft_limit: int = 240, hard_limit: int = 280) -> str:
    trimmed = " ".join(text.split())
    if len(trimmed) <= soft_limit:
        return trimmed
    if len(trimmed) <= hard_limit:
        return trimmed
    return trimmed[: hard_limit - 3] + "..."


def _normalize_style(value: str | None) -> str:
    if value in {"founder", "devrel", "product"}:
        return value
    return "founder"


def _normalize_audience(value: str | None) -> str:
    if value in {"engineers", "pm", "founders"}:
        return value
    return "engineers"


def _normalize_length(value: str | None) -> str:
    if value in {"short", "medium", "long"}:
        return value
    return "medium"


def _length_settings(length_setting: str) -> dict[str, int]:
    if length_setting == "short":
        return {
            "section_count": 2,
            "bullet_per_slide": 2,
            "tweet_bullets": 2,
            "tweet_count": 4,
            "newsletter_bullets": 3,
            "newsletter_code_blocks": 1,
        }
    if length_setting == "long":
        return {
            "section_count": 6,
            "bullet_per_slide": 4,
            "tweet_bullets": 5,
            "tweet_count": 9,
            "newsletter_bullets": 8,
            "newsletter_code_blocks": 2,
        }
    return {
        "section_count": 4,
        "bullet_per_slide": 3,
        "tweet_bullets": 4,
        "tweet_count": 7,
        "newsletter_bullets": 5,
        "newsletter_code_blocks": 1,
    }
