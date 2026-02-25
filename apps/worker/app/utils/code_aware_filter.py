import ast
import re
from dataclasses import dataclass


@dataclass
class CodeBlock:
    index: int
    language: str
    body: str


class CodeAwareFilter:
    FENCED_BLOCK_PATTERN = re.compile(r"```(?P<lang>[\w+-]*)\n(?P<body>.*?)```", re.DOTALL)

    def extract_code_blocks(self, text: str) -> list[CodeBlock]:
        blocks: list[CodeBlock] = []
        for idx, match in enumerate(self.FENCED_BLOCK_PATTERN.finditer(text)):
            blocks.append(
                CodeBlock(
                    index=idx,
                    language=(match.group("lang") or "").strip().lower(),
                    body=match.group("body"),
                )
            )
        return blocks

    def is_ast_parseable(self, language: str, code: str) -> bool:
        if language in ("python", "py"):
            try:
                ast.parse(code)
                return True
            except SyntaxError:
                return False
        return True

    def assert_preserved(self, source: str, transformed: str) -> None:
        source_blocks = self.extract_code_blocks(source)
        transformed_blocks = self.extract_code_blocks(transformed)

        if len(source_blocks) != len(transformed_blocks):
            raise ValueError("Code block count changed during transformation")

        for original, new in zip(source_blocks, transformed_blocks, strict=True):
            if original.body != new.body:
                raise ValueError(f"Code block {original.index} was modified")
            if not self.is_ast_parseable(original.language, original.body):
                raise ValueError(f"Code block {original.index} failed AST parse validation")

    def inject_non_editable_directive(self, text: str) -> str:
        return (
            "Never modify code blocks. Do not rename variables inside code blocks. Preserve fenced code exactly.\n\n"
            + text
        )
