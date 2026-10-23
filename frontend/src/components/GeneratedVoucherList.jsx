import { useQuery } from "@tanstack/react-query";
import { getAllGeneratedVoucher } from "@/api/voucherApi";
import { Inbox, CheckCircle2, Clock } from "lucide-react";
import { useState } from "react";

export default function GeneratedVoucherList() {
  const [selectedGenerated, setSelectedGenerated] = useState();
  const { data: generatedVoucherList, isLoading } = useQuery({
    queryKey: ["generatedVoucherList"],
    queryFn: getAllGeneratedVoucher,
  });

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-16">
        <span className="loading loading-ring loading-lg"></span>
        <p className="text-sm text-gray-600 mt-2">Memuat kode terbit…</p>
      </div>
    );
  }

  const handleClickRow = (item) => {
    setSelectedGenerated(item.voucherReference);
    document.getElementById("generated-voucher-detail-modal")?.showModal();
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-3 gap-2">
        <div>
          <h2 className="text-base md:text-lg font-bold text-blue-950">
            Kode Terbit (Generated)
          </h2>
          <p className="text-xs text-gray-500">
            Hasil generate dari aturan — ini yang di-redeem kasir
          </p>
        </div>
        <span className="badge badge-ghost">
          {generatedVoucherList?.data?.length || 0}
        </span>
      </div>

      {!generatedVoucherList?.data?.length ? (
        <div className="flex flex-col items-center justify-center py-12 space-y-3">
          <Inbox size={40} className="text-gray-300" />
          <p className="text-center text-base font-semibold text-gray-600">
            Belum ada kode terbit
          </p>
          <p className="text-xs text-blue-700 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2 max-w-md text-center">
            Kode muncul setelah customer generate via QR publik / transaksi yang
            memicu future voucher.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gradient-to-r from-blue-600 to-blue-950 text-white">
              <tr className="text-center">
                <th className="py-2 px-3 font-medium text-xs uppercase">
                  Tanggal
                </th>
                <th className="py-2 px-3 font-medium text-xs uppercase">
                  Sumber aturan
                </th>
                <th className="py-2 px-3 font-medium text-xs uppercase">
                  Kode privat
                </th>
                <th className="py-2 px-3 font-medium text-xs uppercase">
                  Outlet
                </th>
                <th className="py-2 px-3 font-medium text-xs uppercase">
                  Email
                </th>
                <th className="py-2 px-3 font-medium text-xs uppercase">
                  Terkirim
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {generatedVoucherList?.data?.map((voucher) => (
                <tr
                  key={voucher._id}
                  className="hover:bg-blue-50 cursor-pointer text-center"
                  onClick={() => handleClickRow(voucher)}
                >
                  <td className="py-2.5 px-3 text-gray-800">
                    {new Date(voucher.createdAt).toLocaleDateString("id-ID", {
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                    })}
                  </td>
                  <td className="py-2.5 px-3">
                    {voucher?.voucherReference?.judulVoucher || "—"}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-xs">
                    {voucher?.privateVoucherCode || "—"}
                  </td>
                  <td className="py-2.5 px-3 text-xs text-gray-600 max-w-[8rem] truncate">
                    {Array.isArray(voucher?.outletList) &&
                    voucher.outletList.length
                      ? `${voucher.outletList.length} outlet`
                      : "Semua"}
                  </td>
                  <td className="py-2.5 px-3 text-xs truncate max-w-[10rem]">
                    {voucher?.email || "—"}
                  </td>
                  <td className="py-2.5 px-3">
                    {voucher?.isSend ? (
                      <span className="inline-flex items-center gap-1 text-xs text-green-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Terkirim
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-amber-700">
                        <Clock className="w-3.5 h-3.5" />
                        Pending
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <dialog id="generated-voucher-detail-modal" className="modal">
        <div className="modal-box max-w-lg">
          <h3 className="font-bold text-lg mb-2">Detail aturan sumber</h3>
          {selectedGenerated ? (
            <dl className="text-sm space-y-1.5">
              <div className="flex justify-between gap-2">
                <dt className="text-gray-500">Judul</dt>
                <dd className="font-medium">
                  {selectedGenerated.judulVoucher}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-gray-500">Potongan</dt>
                <dd>
                  {Intl.NumberFormat("id-ID", {
                    style: "currency",
                    currency: "IDR",
                    minimumFractionDigits: 0,
                  }).format(selectedGenerated.potongan || 0)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-gray-500">Berlaku hingga</dt>
                <dd>
                  {selectedGenerated.berlakuHingga
                    ? new Date(
                        selectedGenerated.berlakuHingga,
                      ).toLocaleDateString("id-ID")
                    : "—"}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-gray-500">Tidak ada detail</p>
          )}
          <div className="modal-action">
            <form method="dialog">
              <button className="btn btn-sm">Tutup</button>
            </form>
          </div>
        </div>
        <form method="dialog" className="modal-backdrop">
          <button>close</button>
        </form>
      </dialog>
    </div>
  );
}
