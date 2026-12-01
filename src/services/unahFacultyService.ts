export interface UnahFacultyOption {
  id: string;
  name: string;
  shortName: string;
  portalUrl: string;
  imageUrl: string;
  sourceLabel: string;
  keywords: string[];
}

export interface UnahFacultySearchResponse {
  checkedAt: string;
  registroOnline: boolean;
  facultadesPortalOnline: boolean;
  registroLogoUrl: string;
  recommendedId: string | null;
  faculties: UnahFacultyOption[];
}

export async function searchUnahFaculties(params?: {
  query?: string;
  career?: string;
  refresh?: boolean;
}): Promise<UnahFacultySearchResponse> {
  const sp = new URLSearchParams();
  if (params?.query?.trim()) sp.set('q', params.query.trim());
  if (params?.career?.trim()) sp.set('career', params.career.trim());
  if (params?.refresh) sp.set('refresh', '1');

  const qs = sp.toString();
  const response = await fetch(`/api/unah/faculties${qs ? `?${qs}` : ''}`);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'No se pudo consultar el sistema de registro UNAH.');
  }
  return data as UnahFacultySearchResponse;
}
