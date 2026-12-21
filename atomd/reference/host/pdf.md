# atomd.pdf

### atomd.pdf.marks

Reads any file (API 1.77). Use call. Grant via name or matching pattern in capabilities.host.

```ts
Data: { path: string }
Result: PdfMarks
```

### atomd.pdf.addMark

Marks PDFs (API 1.77). Use call. Grant via name or matching pattern in capabilities.host.

```ts
Data: { path: string; page: number; text?: string; region?: [number, number, number, number]; kind?: "highlight" | "underline"; color?: string; comment?: string; ifHash?: string }
Result: { id: string; mark: PdfMark; hash: string }
```

### atomd.pdf.editMark

Marks PDFs (API 1.77). Use call. Grant via name or matching pattern in capabilities.host.

```ts
Data: { path: string; id: string; kind?: "highlight" | "underline"; color?: string; comment?: string; ifHash?: string }
Result: { mark: PdfMark; hash: string }
```

### atomd.pdf.removeMark

Marks PDFs (API 1.77). Use call. Grant via name or matching pattern in capabilities.host.

```ts
Data: { path: string; id: string; ifHash?: string }
Result: { hash: string }
```
