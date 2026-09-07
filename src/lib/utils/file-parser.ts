export interface ExtractedFileAttachment {
  id: string;
  name: string;
  size: number;
  type: string;
  text: string;
}

export async function parseUploadedFile(file: File): Promise<ExtractedFileAttachment> {
  const id = `file-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const name = file.name;
  const size = file.size;
  const type = file.type || 'text/plain';

  // Read text content
  const text = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      resolve(e.target?.result as string || '');
    };
    reader.onerror = () => reject(new Error(`Failed to read file ${name}`));
    reader.readAsText(file);
  });

  return {
    id,
    name,
    size,
    type,
    text: text.slice(0, 50_000), // Sensible 50k char truncation for model context
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
