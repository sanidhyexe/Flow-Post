import httpx
from bs4 import BeautifulSoup
from markdownify import markdownify


async def ingest_source(source_type: str, github_url: str | None, markdown: str | None) -> str:
    if source_type == "markdown" and markdown:
        return markdown

    if source_type == "github_url" and github_url:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.get(github_url)
            response.raise_for_status()
            html = response.text

        soup = BeautifulSoup(html, "html.parser")
        readme_container = soup.find("article") or soup.body
        cleaned_html = readme_container.prettify() if readme_container else html
        return markdownify(cleaned_html)

    raise ValueError("Invalid source payload")
