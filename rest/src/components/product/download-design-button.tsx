import { useState } from "react";
import axios from "axios";
import { Download, Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import { getAuthCredentials } from "@utils/auth-utils";

type Props = { id: string | number; name: string };

export default function DownloadDesignButton({ id, name }: Props) {
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    try {
      const { data, headers } = await axios.get("/api/products/design", {
        params: { id },
        responseType: "blob",
        headers: { Authorization: `Bearer ${getAuthCredentials().token}` },
      });
      const fileName = /filename\*=UTF-8''(\S+)/.exec(headers["content-disposition"])?.[1];

      const url = URL.createObjectURL(data);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName ? decodeURIComponent(fileName) : `design-${id}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Give the browser time to start saving the file.
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (error: any) {
      // Errors are JSON, but arrive as a blob like the file would.
      const message = await error?.response?.data
        ?.text?.()
        .then((text: string) => JSON.parse(text).error)
        .catch(() => undefined);
      toast.error(message || "Không tải được file design");
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={download}
      disabled={busy}
      title="Tải design gốc"
      aria-label={`Tải design gốc: ${name}`}
      className="text-blue-600 transition duration-200 hover:text-blue-800 disabled:opacity-50"
    >
      {busy ? (
        <Loader2 className="w-4 h-4 animate-spin" />
      ) : (
        <Download className="w-4 h-4" />
      )}
    </button>
  );
}
