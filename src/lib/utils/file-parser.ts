export interface ExtractedFileAttachment {
  id: string;
  name: string;
  size: number;
  type: string;
  text: string;
  dataUrl?: string;
}

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];

export async function parseUploadedFile(file: File): Promise<ExtractedFileAttachment> {
  const id = `file-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const name = file.name;
  const size = file.size;
  const type = file.type || 'text/plain';

  if (IMAGE_TYPES.includes(type)) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve((e.target?.result as string) || '');
      reader.onerror = () => reject(new Error(`Failed to read image ${name}`));
      reader.readAsDataURL(file);
    });
    return { id, name, size, type, text: '', dataUrl };
  }

  const text = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      resolve((e.target?.result as string) || '');
    };
    reader.onerror = () => reject(new Error(`Failed to read file ${name}`));
    reader.readAsText(file);
  });

  return {
    id,
    name,
    size,
    type,
    text: text.slice(0, 50_000),
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isImageFile(type: string): boolean {
  return IMAGE_TYPES.includes(type);
}