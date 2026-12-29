import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

export function formatPKR(value: number | string | null | undefined): string {
  const num = Number(value || 0);
  return `PKR ${num.toLocaleString('en-PK', { maximumFractionDigits: 0 })}`;
}

export function formatNum(value: number | string | null | undefined): string {
  return Number(value || 0).toLocaleString('en-PK');
}

export function formatDate(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value.length === 10 ? `${value}T12:00:00Z` : value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('en-PK', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function labelize(value?: string | null): string {
  if (!value) return '—';
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function buildGoogleMapsUrl(address?: string, lat?: number | null, lng?: number | null): string | null {
  if (lat != null && lng != null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;
  }
  if (address && address.trim()) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address.trim())}`;
  }
  return null;
}

export function exportRowsToExcel(filename: string, sheetName: string, rows: Array<Record<string, unknown>>) {
  if (!rows.length) return;
  const formatted = rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      out[labelize(k)] = v ?? '';
    }
    return out;
  });
  const ws = XLSX.utils.json_to_sheet(formatted);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

export function exportRowsToPDF(title: string, subtitle: string, rows: Array<Record<string, unknown>>, filename: string) {
  const doc = new jsPDF({ orientation: Object.keys(rows[0] || {}).length > 6 ? 'landscape' : 'portrait' });
  doc.setFontSize(16);
  doc.setTextColor(23, 32, 51);
  doc.text(title, 14, 18);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle, 14, 24);

  if (rows.length === 0) {
    doc.setFontSize(11);
    doc.text('No records available for the selected range.', 14, 38);
  } else {
    const keys = Object.keys(rows[0]);
    const head = [keys.map(labelize)];
    const body = rows.map((r) => keys.map((k) => String(r[k] ?? '')));
    autoTable(doc, {
      head,
      body,
      startY: 30,
      styles: { fontSize: 8, cellPadding: 2.5 },
      headStyles: { fillColor: [37, 99, 235], textColor: 255 },
      alternateRowStyles: { fillColor: [245, 247, 252] },
    });
  }
  doc.save(`${filename}.pdf`);
}

export function downloadSaleInvoicePDF(sale: any, items: any[], plant: any) {
  const doc = new jsPDF();
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(plant?.name || 'Water Filtration Plant', 14, 15);
  doc.setFontSize(9);
  doc.text([plant?.address, plant?.city, plant?.phone].filter(Boolean).join('  ·  ') || 'Pure 19L Drinking Water', 14, 22);

  doc.setTextColor(23, 32, 51);
  doc.setFontSize(12);
  doc.text(`Invoice: ${sale.invoice_no}`, 14, 40);
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Date: ${formatDate(sale.sale_date)}`, 14, 47);
  doc.text(`Customer: ${sale.customer_name}`, 14, 53);
  doc.text(`Payment Method: ${labelize(sale.payment_method)} (${labelize(sale.payment_status)})`, 14, 59);

  const body = (items || []).map((it: any) => [
    it.description,
    String(it.qty),
    formatPKR(it.unit_price),
    formatPKR(it.line_total),
  ]);

  autoTable(doc, {
    head: [['Description', 'Qty', 'Unit Price', 'Total']],
    body,
    startY: 68,
    headStyles: { fillColor: [23, 32, 51], textColor: 255 },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
  });

  const finalY = ((doc as any).lastAutoTable?.finalY || 110) + 10;
  doc.setFontSize(10);
  doc.setTextColor(23, 32, 51);
  if (Number(sale.discount_amount) > 0) {
    doc.text(`Discount: -${formatPKR(sale.discount_amount)}`, 196, finalY, { align: 'right' });
  }
  doc.setFontSize(12);
  doc.text(`Total: ${formatPKR(sale.total_amount)}`, 196, finalY + 8, { align: 'right' });
  doc.setFontSize(10);
  doc.text(`Paid: ${formatPKR(sale.paid_amount)}`, 196, finalY + 15, { align: 'right' });
  doc.text(`Balance Due: ${formatPKR(sale.due_amount)}`, 196, finalY + 22, { align: 'right' });

  if (plant?.invoice_footer) {
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(plant.invoice_footer, 105, 280, { align: 'center' });
  }

  doc.save(`${sale.invoice_no}.pdf`);
}
