export default function Placeholder({ title }) {
  return (
    <div>
      <h1 className="text-2xl font-bold text-blue-950">{title}</h1>
      <div className="mt-4 rounded-xl bg-white p-6 shadow">
        <p className="text-slate-500">This section is not built yet.</p>
      </div>
    </div>
  )
}