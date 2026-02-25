from typing import List
from pydantic import BaseModel, Field


class LinkedInSlide(BaseModel):
    text: str = Field(min_length=1)
    image_prompt: str = Field(min_length=1)


class WaterfallOutput(BaseModel):
    linkedin_carousel: List[LinkedInSlide] = Field(min_length=1)
    twitter_thread: List[str] = Field(min_length=1)
    newsletter_summary: str = Field(min_length=1)


class JobPayload(BaseModel):
    id: str
    sourceType: str
    githubUrl: str | None = None
    markdown: str | None = None
    stylePreset: str | None = None
    audience: str | None = None
    length: str | None = None
