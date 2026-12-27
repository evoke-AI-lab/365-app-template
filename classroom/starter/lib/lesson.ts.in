import data from '@/lesson/course.json'

export type View = { key: string; className: string; entry: string; styles: string[]; markup: string }
export const course: { views: View[] } = data

// Only templates shipped with the app can run. No URL, query or file input becomes HTML here.
export function selectView(key: string | string[] | undefined): View {
  return course.views.find((view) => view.key === key) ?? course.views[0]
}
export function assetUrl(key: string, type: 'js' | 'css', base = process.env.NEXT_PUBLIC_BASE_PATH ?? ''): string {
  return `${base}/work/${key}.${type}`
}
