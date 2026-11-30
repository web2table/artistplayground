'use client';

import { useEffect, useRef, useState } from 'react';
import ExcelJS from 'exceljs';
import { createStaffSupabaseBrowserClient } from '@/lib/supabase/browser';
import { useStaffSessionProfile } from './staff-session-context';

type BoxOfficePerformance = { id: string; starts_at: string; venue_name: string; production_title: string; categories: { id: string; name: string; price: number; remaining: number }[] };
type SaleAttendee = { full_name: string; birth_date: string };
type ScanPerformance = { id: string; starts_at: string; venue_name: string; production_title: string };
type ScanResult = { result: string; message: string; ticket_reference?: string; attendee_name?: string; birth_date?: string | null; ticket_category?: string; production_title?: string; starts_at?: string | null; venue_name?: string | null };
type AudiencePerformance = { id:string; starts_at:string; venue_name:string; production_title:string };
type AudienceTicket = { ticket_id:string; ticket_reference:string; attendee_name:string; birth_date:string; ticket_category:string; status:'inside'|'not_inside'; redeemed_at:string|null };
type AudienceData = { performance:AudiencePerformance; totals:{total:number;inside:number;not_inside:number}; tickets:AudienceTicket[]; refreshed_at:string };

type RefundRow = { id:string; booking_reference:string; purchaser_name:string; purchaser_email:string; booking_status:string; payment_method:string; provider:string; payment_status:string; currency:string; provider_reference:string|null; amount:number; status:string; reason:string; requested_at:string; reviewed_at:string|null; completed_at:string|null };

type OverviewData = {
  generated_at:string;
  metrics:{active_productions:number;upcoming_performances:number;tickets_issued:number;pending_bookings:number;paid_revenue:number};
  upcoming:{id:string;title:string;starts_at:string;venue_name:string;capacity:number;sold:number;remaining:number;categories:{name:string;sold:number;allocation:number}[]}[];
  recent_bookings:{booking_reference:string;purchaser_name:string;status:string;total_amount:number;currency:string;created_at:string}[];
};
type StaffReportData = {
  generated_at: string;
  filters: { production_id: string };
  available_productions: { id: string; title: string; status: string }[];
  metrics: { paid_revenue: number; gross_ticket_sales: number; net_ticket_sales: number; successful_refunds: number; net_revenue: number; paid_transactions: number; tickets_sold: number; admissions: number; completed_show_attendance_rate: number | null; completed_show_tickets: number; completed_show_admissions: number; pending_bookings: number };
  payment_methods: { method: string; transactions: number; amount: number }[];
  productions: { production_id: string; title: string; tickets_sold: number; ticket_value: number; admissions: number }[];
  performances: { id: string; title: string; starts_at: string; venue_name: string; status: string; tickets_sold: number; ticket_value: number; admissions: number }[];
};

type BookingLookup = {
  booking: { booking_reference: string; purchaser_name: string; purchaser_email: string; status: string; currency: string; subtotal: number; total_amount: number; created_at: string; confirmed_at: string | null };
  tickets: { ticket_reference: string; status: string; attendee_name: string; category: string; performance: { starts_at: string; venue_name: string; status: string } | null }[];
  payments: { id: string; method: string; status: string; amount: number; currency: string; provider_reference: string | null; created_at: string }[];
};



export default function StaffDashboardPage() {
  const profile = useStaffSessionProfile();
  const [overview,setOverview]=useState<OverviewData|null>(null);
  const [overviewLoading,setOverviewLoading]=useState(false);
  const [overviewError,setOverviewError]=useState('');
  const [refunds, setRefunds] = useState<RefundRow[]>([]);
  const [refundLoading, setRefundLoading] = useState(false);
  const [refundMessage, setRefundMessage] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [scanCredential, setScanCredential] = useState('');
  const [scanLoading, setScanLoading] = useState(false);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [audiencePerformances,setAudiencePerformances]=useState<AudiencePerformance[]>([]);
  const [audiencePerformanceId,setAudiencePerformanceId]=useState('');
  const [audienceData,setAudienceData]=useState<AudienceData|null>(null);
  const [audienceLoading,setAudienceLoading]=useState(false);
  const [audienceError,setAudienceError]=useState('');
  const [audienceFilter,setAudienceFilter]=useState<'all'|'inside'|'not_inside'>('all');
  const [audienceSearch,setAudienceSearch]=useState('');
  const [audiencePage,setAudiencePage]=useState(1);
  const audiencePageSize=10;
  const [audienceMenuOpen,setAudienceMenuOpen]=useState(false);
  const [cameraMessage, setCameraMessage] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const [activeTab, setActiveTab] = useState(() => typeof window === 'undefined' ? 'overview' : ((['sales','payments'].includes(window.location.hash.slice(1)) ? 'reports' : window.location.hash.slice(1) === 'bookings' ? 'overview' : window.location.hash.slice(1) || 'overview')));
    useEffect(() => { const sync = () => setActiveTab(['sales','payments'].includes(window.location.hash.slice(1)) ? 'reports' : window.location.hash.slice(1) === 'bookings' ? 'overview' : window.location.hash.slice(1) || 'overview'); window.addEventListener('hashchange', sync); return () => window.removeEventListener('hashchange', sync); }, []);
  const [bookingReference, setBookingReference] = useState('');
  const [bookingLoading, setBookingLoading] = useState(false);
  const [ticketEmailLoading, setTicketEmailLoading] = useState(false);
  const [ticketEmailMessage, setTicketEmailMessage] = useState('');
  const [bookingMessage, setBookingMessage] = useState('');
  const [bookingResult, setBookingResult] = useState<BookingLookup | null>(null);
  const [performances, setPerformances] = useState<BoxOfficePerformance[]>([]);
  const [boxOfficeLoading, setBoxOfficeLoading] = useState(false);
  const [boxOfficeError, setBoxOfficeError] = useState('');
  const [selectedPerformance, setSelectedPerformance] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [performanceMenuOpen, setPerformanceMenuOpen] = useState(false);
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [purchaserName, setPurchaserName] = useState('');
  const [purchaserEmail, setPurchaserEmail] = useState('');
  const [confirmPurchaserEmail, setConfirmPurchaserEmail] = useState('');
  const [purchaserIsAttendee, setPurchaserIsAttendee] = useState(false);
  const [selectedPurchaserAttendee, setSelectedPurchaserAttendee] = useState('');
  const [purchaserAttendeeMenuOpen, setPurchaserAttendeeMenuOpen] = useState(false);
  const [saleAttendees, setSaleAttendees] = useState<SaleAttendee[]>([{ full_name: '', birth_date: '' }]);
  const [saleLoading, setSaleLoading] = useState(false);
  const [saleMessage, setSaleMessage] = useState('');
  const [saleReceipt, setSaleReceipt] = useState<{ booking_reference: string; ticket_count: number; subtotal: number; tickets: { ticket_reference: string; attendee_name: string }[] } | null>(null);
  const [reports, setReports] = useState<StaffReportData | null>(null);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsError, setReportsError] = useState('');
  const [reportsProductionId, setReportsProductionId] = useState('');
  const [reportsProductionMenuOpen, setReportsProductionMenuOpen] = useState(false);

  async function loadOverview() {
    setOverviewLoading(true); setOverviewError('');
    try {
      const supabase=createStaffSupabaseBrowserClient();
      const {data,error}=await supabase.functions.invoke('staff-overview',{body:{}});
      if(error||!data?.ok) throw new Error(data?.error||error?.message||'Unable to load overview.');
      setOverview(data as OverviewData);
    } catch(err) { setOverviewError(err instanceof Error?err.message:'Unable to load overview.'); }
    finally { setOverviewLoading(false); }
  }

  useEffect(()=>{if(activeTab==='overview'&&profile) void loadOverview();},[activeTab,profile]);

  async function exportReportsToExcel() {
    if (!reports) return;
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Artist Playground';
    workbook.subject = 'Lifetime production ticket sales report';
    workbook.title = 'Artist Playground Production Sales Report';
    workbook.company = 'Artist Playground';
    workbook.created = new Date();
    workbook.modified = new Date();
    workbook.calcProperties.fullCalcOnLoad = true;

    const navy = 'FF101923';
    const navyDeep = 'FF0B1118';
    const cyan = 'FF19BFE5';
    const cyanPale = 'FFE8F8FC';
    const white = 'FFFFFFFF';
    const ink = 'FF18212B';
    const muted = 'FF64748B';
    const line = 'FFD8E1E8';
    const soft = 'FFF3F7FA';
    const green = 'FFE8F5EC';
    const pesoFormat = '₱#,##0.00;[Red](₱#,##0.00)';
    const generatedAt = new Date(reports.generated_at);
    const selectedProduction = reports.available_productions.find(item => item.id === reports.filters.production_id);
    const period = selectedProduction?.title || 'All productions';
    const datePart = reports.filters.production_id
      ? `_${(selectedProduction?.title || 'selected-production').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
      : '_all-productions';

    const applyTitle = (sheet: ExcelJS.Worksheet, title: string, subtitle: string, lastCol: number) => {
      sheet.views = [{ state: 'frozen', ySplit: 4, showGridLines: false }];
      sheet.mergeCells(1, 1, 1, lastCol);
      const titleCell = sheet.getCell(1, 1);
      titleCell.value = 'ARTIST PLAYGROUND';
      titleCell.font = { name: 'Aptos Display', size: 17, bold: true, color: { argb: white } };
      titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
      titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      sheet.getRow(1).height = 34;
      sheet.mergeCells(2, 1, 2, lastCol);
      const subtitleCell = sheet.getCell(2, 1);
      subtitleCell.value = title;
      subtitleCell.font = { name: 'Aptos', size: 12, bold: true, color: { argb: white } };
      subtitleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
      subtitleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      sheet.getRow(2).height = 25;
      sheet.mergeCells(3, 1, 3, lastCol);
      const meta = sheet.getCell(3, 1);
      meta.value = `${subtitle}  |  Production: ${period}  |  Generated: ${generatedAt.toLocaleString('en-PH')}`;
      meta.font = { name: 'Aptos', size: 9, color: { argb: muted }, italic: true };
      meta.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF0F5' } };
      meta.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      sheet.getRow(3).height = 23;
      sheet.getRow(4).height = 9;
    };
    const section = (sheet: ExcelJS.Worksheet, rowNumber: number, label: string, lastCol: number) => {
      sheet.mergeCells(rowNumber, 1, rowNumber, lastCol);
      const row = sheet.getRow(rowNumber);
      row.getCell(1).value = label;
      row.height = 23;
      row.eachCell({ includeEmpty: true }, cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
        cell.font = { name: 'Aptos', size: 10, bold: true, color: { argb: white } };
        cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      });
    };
    const header = (sheet: ExcelJS.Worksheet, rowNumber: number) => {
      const row = sheet.getRow(rowNumber);
      row.height = 25;
      row.eachCell({ includeEmpty: true }, cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: cyan } };
        cell.font = { name: 'Aptos', size: 9, bold: true, color: { argb: navyDeep } };
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
        cell.border = { bottom: { style: 'medium', color: { argb: navy } } };
      });
    };
    const body = (sheet: ExcelJS.Worksheet, startRow: number, endRow: number, lastCol: number) => {
      for (let rowNumber = startRow; rowNumber <= endRow; rowNumber++) {
        const row = sheet.getRow(rowNumber);
        row.height = 22;
        for (let col = 1; col <= lastCol; col++) {
          const cell = row.getCell(col);
          cell.font = { name: 'Aptos', size: 10, color: { argb: ink } };
          cell.alignment = { vertical: 'middle', horizontal: col === 1 ? 'left' : 'right' };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowNumber % 2 === 0 ? white : soft } };
          cell.border = { bottom: { style: 'hair', color: { argb: line } } };
        }
      }
    };
    const setPrint = (sheet: ExcelJS.Worksheet, lastCol: number) => {
      sheet.pageSetup = {
        paperSize: 9, orientation: lastCol > 5 ? 'landscape' : 'portrait',
        fitToPage: true, fitToWidth: 1, fitToHeight: 0,
        margins: { left: 0.3, right: 0.3, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
      };
      sheet.headerFooter.oddFooter = '&LArtist Playground&CConfidential management report&RPage &P of &N';
    };

    // Summary: executive overview with highlighted financial totals.
    const summary = workbook.addWorksheet('Summary');
    summary.columns = [{ width: 34 }, { width: 23 }, { width: 4 }, { width: 30 }];
    applyTitle(summary, 'PRODUCTION SALES — EXECUTIVE SUMMARY', 'Lifetime ticket sales and attendance snapshot', 4);
    section(summary, 5, 'PRODUCTION FINANCIAL PERFORMANCE', 4);
    summary.addRow(['Metric', 'Amount / Count', '', '']);
    header(summary, 6);
    const financialStart = 7;
    [
      ['Gross ticket sales', Number(reports.metrics.gross_ticket_sales), 'currency'],
      ['Successful refunds', Number(reports.metrics.successful_refunds), 'currency'],
      ['Net ticket sales', Number(reports.metrics.net_ticket_sales), 'currency'],
    ].forEach(([label, value]) => summary.addRow([label, value, '', '']));
    body(summary, financialStart, financialStart + 2, 4);
    for (let row = financialStart; row <= financialStart + 2; row++) {
      summary.getCell(row, 2).numFmt = pesoFormat;
    }
    summary.getRow(financialStart + 2).getCell(1).font = { name: 'Aptos', size: 10, bold: true, color: { argb: ink } };
    summary.getRow(financialStart + 2).getCell(2).font = { name: 'Aptos', size: 11, bold: true, color: { argb: 'FF087443' } };
    summary.getRow(financialStart + 2).getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: green } };
    summary.getRow(financialStart + 2).getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: green } };

    section(summary, 14, 'TICKETS & ATTENDANCE', 4);
    summary.addRow(['Metric', 'Count / Rate', '', '']);
    header(summary, 15);
    [
      ['Tickets sold', reports.metrics.tickets_sold],
      ['Recorded admissions', reports.metrics.admissions],
      ['Completed-show tickets', reports.metrics.completed_show_tickets],
      ['Completed-show admissions', reports.metrics.completed_show_admissions],
      ['Attendance rate', reports.metrics.completed_show_attendance_rate === null ? 'N/A' : reports.metrics.completed_show_attendance_rate / 100],
    ].forEach(([label, value]) => summary.addRow([label, value, '', '']));
    body(summary, 16, 20, 4);
    summary.getCell('B20').numFmt = '0.0%';
    summary.mergeCells('A22:D22');
    summary.getCell('A22').value = 'Prepared for internal management use. Net ticket sales reflect ticket face value less successful refunds.';
    summary.getCell('A22').font = { name: 'Aptos', size: 9, italic: true, color: { argb: muted } };
    summary.getCell('A22').alignment = { wrapText: true, vertical: 'middle' };
    summary.getRow(22).height = 30;
    summary.views = [{ state: 'frozen', ySplit: 6, showGridLines: false }];
    setPrint(summary, 4);

    // Payment method breakdown.
    const payments = workbook.addWorksheet('Payment Methods');
    payments.columns = [{ header: 'PAYMENT METHOD', key: 'method', width: 28 }, { header: 'PAID TRANSACTIONS', key: 'transactions', width: 22 }, { header: 'PAID AMOUNT (PHP)', key: 'amount', width: 24 }];
    applyTitle(payments, 'PAYMENT METHOD BREAKDOWN', 'Verified successful payments by collection method', 3);
    payments.addRow(['Payment method', 'Paid transactions', 'Paid amount (PHP)']);
    header(payments, 5);
    const paymentRows = reports.payment_methods.length ? reports.payment_methods : [{ method: 'No paid transactions', transactions: 0, amount: 0 }];
    paymentRows.forEach(item => payments.addRow([item.method === 'paymongo' ? 'PayMongo' : item.method.toUpperCase(), item.transactions, Number(item.amount)]));
    body(payments, 6, 5 + paymentRows.length, 3);
    for (let row = 6; row <= 5 + paymentRows.length; row++) payments.getCell(row, 3).numFmt = pesoFormat;
    payments.autoFilter = { from: 'A5', to: `C${5 + paymentRows.length}` };
    payments.views = [{ state: 'frozen', ySplit: 5, showGridLines: false }];
    setPrint(payments, 3);

    // Production rollup.
    const productions = workbook.addWorksheet('Productions');
    productions.columns = [{ header: 'PRODUCTION', key: 'production', width: 36 }, { header: 'TICKETS SOLD', key: 'sold', width: 18 }, { header: 'ADMISSIONS', key: 'admissions', width: 18 }, { header: 'TICKET VALUE (PHP)', key: 'value', width: 24 }];
    applyTitle(productions, 'PRODUCTION PERFORMANCE', 'Ticket sales and admissions grouped by production', 4);
    productions.addRow(['Production', 'Tickets sold', 'Admissions', 'Ticket value (PHP)']);
    header(productions, 5);
    const productionRows = reports.productions.length ? reports.productions : [{ title: 'No ticket activity', tickets_sold: 0, admissions: 0, ticket_value: 0 }];
    productionRows.forEach(item => productions.addRow([item.title, item.tickets_sold, item.admissions, Number(item.ticket_value)]));
    body(productions, 6, 5 + productionRows.length, 4);
    for (let row = 6; row <= 5 + productionRows.length; row++) productions.getCell(row, 4).numFmt = pesoFormat;
    productions.autoFilter = { from: 'A5', to: `D${5 + productionRows.length}` };
    productions.views = [{ state: 'frozen', ySplit: 5, showGridLines: false }];
    setPrint(productions, 4);

    // Detailed performance schedule.
    const performances = workbook.addWorksheet('Performances');
    performances.columns = [
      { header: 'PRODUCTION', key: 'production', width: 32 },
      { header: 'PERFORMANCE DATE & TIME', key: 'date', width: 27 },
      { header: 'VENUE', key: 'venue', width: 28 },
      { header: 'STATUS', key: 'status', width: 18 },
      { header: 'TICKETS SOLD', key: 'sold', width: 16 },
      { header: 'ADMISSIONS', key: 'admissions', width: 16 },
      { header: 'TICKET VALUE (PHP)', key: 'value', width: 24 },
    ];
    applyTitle(performances, 'INDIVIDUAL PERFORMANCE DETAIL', 'Sales volume, attendance and ticket face value by scheduled performance', 7);
    performances.addRow(['Production', 'Performance date & time', 'Venue', 'Status', 'Tickets sold', 'Admissions', 'Ticket value (PHP)']);
    header(performances, 5);
    const performanceRows = reports.performances.length ? reports.performances : [{ title: 'No performance activity', starts_at: '', venue_name: '', status: '', tickets_sold: 0, admissions: 0, ticket_value: 0 }];
    performanceRows.forEach(item => performances.addRow([
      item.title,
      item.starts_at ? new Date(item.starts_at) : '',
      item.venue_name,
      item.status.replaceAll('_', ' '),
      item.tickets_sold,
      item.admissions,
      Number(item.ticket_value),
    ]));
    body(performances, 6, 5 + performanceRows.length, 7);
    for (let row = 6; row <= 5 + performanceRows.length; row++) {
      performances.getCell(row, 2).numFmt = 'dd mmm yyyy, hh:mm AM/PM';
      performances.getCell(row, 7).numFmt = pesoFormat;
    }
    performances.autoFilter = { from: 'A5', to: `G${5 + performanceRows.length}` };
    performances.views = [{ state: 'frozen', ySplit: 5, showGridLines: false }];
    setPrint(performances, 7);

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `artist-playground-management-report${datePart}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function loadReports(productionId = reportsProductionId) {
    setReportsLoading(true); setReportsError('');
    try {
      const supabase = createStaffSupabaseBrowserClient();
      const { data, error } = await supabase.functions.invoke('staff-reports', {
        body: { production_id: productionId || null },
      });
      if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Unable to load reports.');
      setReports(data as StaffReportData);
    } catch (err) {
      setReportsError(err instanceof Error ? err.message : 'Unable to load reports.');
    } finally {
      setReportsLoading(false);
    }
  }

  useEffect(() => { if (activeTab === 'reports' && profile) void loadReports(); }, [activeTab, profile]);


  async function loadBoxOfficeOptions() {
    setBoxOfficeLoading(true);
    setBoxOfficeError('');
    try {
      const supabase = createStaffSupabaseBrowserClient();
      const { data, error } = await supabase.functions.invoke('staff-box-office', { body: { action: 'options' } });
      if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Unable to load available performances.');
      const available = (data.performances ?? []) as BoxOfficePerformance[];
      setPerformances(available);
      setSelectedPerformance(current => available.some(p => p.id === current) ? current : '');
      setSelectedCategory(current => available.some(p => p.categories.some(category => category.id === current)) ? current : '');
    } catch (err) {
      setPerformances([]);
      setSelectedPerformance('');
      setSelectedCategory('');
      setBoxOfficeError(err instanceof Error ? err.message : 'Unable to load available performances.');
    } finally {
      setBoxOfficeLoading(false);
    }
  }

  useEffect(() => {
    if (activeTab === 'box-office' && profile) void loadBoxOfficeOptions();
  }, [activeTab, profile]);


  async function searchBooking(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBookingLoading(true);
    setBookingMessage('');
    setBookingResult(null);
    try {
      const supabase = createStaffSupabaseBrowserClient();
      const { data, error } = await supabase.functions.invoke('staff-booking-lookup', {
        body: { booking_reference: bookingReference.trim().toUpperCase() },
      });
      if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Booking lookup failed.');
      if (!data.found) {
        setBookingMessage('No booking was found for that reference. Check the reference and try again.');
      } else {
        setBookingResult(data as BookingLookup);
      }
    } catch (err) {
      setBookingMessage(err instanceof Error ? err.message : 'Unable to look up this booking.');
    } finally {
      setBookingLoading(false);
    }
  }


  async function sendTicketEmail() {
    if (!bookingResult) return;
    setTicketEmailLoading(true);
    setTicketEmailMessage('');
    try {
      const supabase = createStaffSupabaseBrowserClient();
      const { data, error } = await supabase.functions.invoke('staff-ticket-email', {
        body: { booking_reference: bookingResult.booking.booking_reference, request_key: crypto.randomUUID() },
      });
      if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Ticket email could not be sent.');
      setTicketEmailMessage(data.already_sent
        ? 'This send request was already completed; no duplicate email was sent.'
        : `Ticket email accepted by Resend for ${data.recipient}. ${data.ticket_count} ticket(s) included.`);
    } catch (err) {
      setTicketEmailMessage(err instanceof Error ? err.message : 'Unable to send ticket email.');
    } finally {
      setTicketEmailLoading(false);
    }
  }

  async function loadRefunds() {
    setRefundLoading(true); setRefundMessage('');
    try { const supabase=createStaffSupabaseBrowserClient(); const {data,error}=await supabase.functions.invoke('staff-refunds',{body:{action:'list'}}); if(error||!data?.ok) throw new Error(data?.error||error?.message||'Unable to load refunds.'); setRefunds(data.refunds as RefundRow[]); }
    catch(err){setRefundMessage(err instanceof Error?err.message:'Unable to load refund requests.');} finally{setRefundLoading(false);}
  }

  async function submitRefundRequest(paymentId:string) {
    if(!bookingResult) return;
    setRefundLoading(true); setRefundMessage('');
    try { const supabase=createStaffSupabaseBrowserClient(); const {data,error}=await supabase.functions.invoke('staff-refunds',{body:{action:'request',booking_reference:bookingReference.trim().toUpperCase(),payment_id:paymentId,reason:refundReason}}); if(error||!data?.ok) throw new Error(data?.error||error?.message||'Unable to submit refund request.'); setRefundReason(''); setRefundMessage('Full-booking refund request submitted for System Admin review.'); await loadRefunds(); }
    catch(err){setRefundMessage(err instanceof Error?err.message:'Unable to submit refund request.');} finally{setRefundLoading(false);}
  }

  async function reviewRefund(refundId:string,decision:'approved'|'rejected') {
    setRefundLoading(true); setRefundMessage('');
    try { const supabase=createStaffSupabaseBrowserClient(); const {data,error}=await supabase.functions.invoke('staff-refunds',{body:{action:'review',refund_id:refundId,decision}}); if(error||!data?.ok) throw new Error(data?.error||error?.message||'Unable to review refund.'); setRefundMessage('Refund request '+decision+'.'); await loadRefunds(); }
    catch(err){setRefundMessage(err instanceof Error?err.message:'Unable to review refund.');} finally{setRefundLoading(false);}
  }

  useEffect(() => {
    if (activeTab === 'refunds' && profile) void loadRefunds();
  }, [activeTab, profile]);


  async function loadAudiencePerformances(){
    try{const supabase=createStaffSupabaseBrowserClient();const {data,error}=await supabase.functions.invoke('staff-ticket-scan',{body:{action:'audience_performances'}});
      if(error||!data?.ok)throw new Error(data?.error||error?.message||'Unable to load performances.');
      const items=(data.performances||[]) as AudiencePerformance[];setAudiencePerformances(items);
      setAudiencePerformanceId(current=>current&&items.some(item=>item.id===current)?current:(items[0]?.id||''));
    }catch(err){setAudienceError(err instanceof Error?err.message:'Unable to load performances.');}
  }
  async function loadAudience(performanceId:string,quiet=false){
    if(!performanceId)return;if(!quiet)setAudienceLoading(true);
    try{const supabase=createStaffSupabaseBrowserClient();const {data,error}=await supabase.functions.invoke('staff-ticket-scan',{body:{action:'audience_list',performance_id:performanceId}});
      if(error||!data?.ok)throw new Error(data?.error||error?.message||'Unable to load audience list.');
      setAudienceData(data as AudienceData);setAudienceError('');
    }catch(err){setAudienceError(err instanceof Error?err.message:'Unable to load audience list.');}
    finally{if(!quiet)setAudienceLoading(false);}
  }
  useEffect(()=>{if(activeTab==='audience'&&profile)void loadAudiencePerformances();},[activeTab,profile]);
  useEffect(()=>{if(activeTab!=='audience'||!audiencePerformanceId)return;void loadAudience(audiencePerformanceId);
    const timer=window.setInterval(()=>void loadAudience(audiencePerformanceId,true),10000);return()=>window.clearInterval(timer);
  },[activeTab,audiencePerformanceId]);

  async function validateTicketValue(value: string) {
    const credential=value.trim(); if(!credential)return;
    setScanLoading(true);setScanResult(null);setCameraMessage('');setScanCredential(credential);
    try { const supabase=createStaffSupabaseBrowserClient();const {data,error}=await supabase.functions.invoke('staff-ticket-scan',{body:{action:'validate',credential,device_label:'Management workspace'}});
      if(error||!data?.ok)throw new Error(data?.error||error?.message||'Ticket validation failed.');setScanResult(data as ScanResult);
    } catch(err){setCameraMessage(err instanceof Error?err.message:'Unable to validate ticket.');} finally{setScanLoading(false);}
  }
  async function submitTicketScan(event:React.FormEvent<HTMLFormElement>){event.preventDefault();await validateTicketValue(scanCredential);}
  async function denyTicketEntry(){
    if(!scanCredential.trim()||!scanResult||!['ready','unpaid','wrong_performance'].includes(scanResult.result))return;
    setScanLoading(true);setCameraMessage('');
    try{const supabase=createStaffSupabaseBrowserClient();const {data,error}=await supabase.functions.invoke('staff-ticket-scan',{body:{action:'deny_entry',credential:scanCredential.trim(),device_label:'Management workspace'}});
      if(error||!data?.ok)throw new Error(data?.error||error?.message||'Unable to record denied entry.');
      setScanResult(current=>current?{...current,result:'denied',message:data.message}:current);
    }catch(err){setCameraMessage(err instanceof Error?err.message:'Unable to record denied entry.');}finally{setScanLoading(false);}
  }
  async function clockInTicket(){
    if(!scanCredential.trim()||scanResult?.result!=='ready')return;setScanLoading(true);setCameraMessage('');
    try{const supabase=createStaffSupabaseBrowserClient();const {data,error}=await supabase.functions.invoke('staff-ticket-scan',{body:{action:'clock_in',credential:scanCredential.trim(),device_label:'Management workspace'}});
      if(error||!data?.ok)throw new Error(data?.error||error?.message||'Unable to record admission.');
      setScanResult(current=>current?{...current,result:data.result,message:data.message,attendee_name:data.attendee_name||current.attendee_name,ticket_reference:data.ticket_reference||current.ticket_reference}:data as ScanResult);
      if(data.result==='accepted')setScanCredential('');
    }catch(err){setCameraMessage(err instanceof Error?err.message:'Unable to record admission.');}finally{setScanLoading(false);}
  }

  async function startQrCamera() {
    setCameraMessage('');
    const Detector = (window as unknown as { BarcodeDetector?: new (options: { formats: string[] }) => { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
    if (!Detector) { setCameraMessage('Camera QR scanning is not supported by this browser. Use a QR scanner connected as a keyboard, or enter the ticket reference.'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      streamRef.current = stream;
      if (!videoRef.current) return;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      const detector = new Detector({ formats: ['qr_code'] });
      const detectFrame = async () => {
        if (!videoRef.current || !streamRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length && codes[0].rawValue) {
            stopQrCamera();
            void validateTicketValue(codes[0].rawValue);
            return;
          }
        } catch { /* Continue scanning the next camera frame. */ }
        frameRef.current = window.requestAnimationFrame(() => { void detectFrame(); });
      };
      frameRef.current = window.requestAnimationFrame(() => { void detectFrame(); });
    } catch {
      setCameraMessage('Unable to access the camera. Check browser camera permissions or enter the ticket reference manually.');
    }
  }

  function stopQrCamera() {
    if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }

  useEffect(() => () => stopQrCamera(), []);

  const currentPerformance = performances.find(p => p.id === selectedPerformance);
  const currentCategory = currentPerformance?.categories.find(category => category.id === selectedCategory);
  const saleTotal = (currentCategory?.price ?? 0) * saleAttendees.length;

  async function submitCashSale(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaleMessage(''); setSaleReceipt(null);
    if (purchaserEmail.trim().toLowerCase() !== confirmPurchaserEmail.trim().toLowerCase()) {
      setSaleMessage('Email addresses do not match. Please enter the same email address in both fields.');
      return;
    }
    if (purchaserIsAttendee && !selectedPurchaserAttendee) {
      setSaleMessage('Select which attendee is the purchaser.');
      return;
    }
    setSaleLoading(true);
    try {
      const supabase = createStaffSupabaseBrowserClient();
      const { data, error } = await supabase.functions.invoke('staff-box-office', {
        body: {
          action: 'create',
          purchaser_name: purchaserName,
          purchaser_email: purchaserEmail,
          idempotency_key: crypto.randomUUID(),
          items: [{ category_id: selectedCategory, attendees: saleAttendees }],
        },
      });
      if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Cash sale failed.');
      setSaleReceipt({ ...data.sale, tickets: data.tickets });
      setSaleMessage('Cash sale recorded and tickets issued.');
      setPurchaserName(''); setPurchaserEmail(''); setConfirmPurchaserEmail(''); setPurchaserIsAttendee(false); setSelectedPurchaserAttendee(''); setSaleAttendees([{ full_name: '', birth_date: '' }]);
      const { data: refreshed } = await supabase.functions.invoke('staff-box-office', { body: { action: 'options' } });
      if (refreshed?.ok) setPerformances(refreshed.performances as BoxOfficePerformance[]);
    } catch (err) {
      setSaleMessage(err instanceof Error ? err.message : 'Unable to record cash sale.');
    } finally { setSaleLoading(false); }
  }


  const filteredAudienceTickets = (audienceData?.tickets || []).filter(ticket=>(audienceFilter==='all'||ticket.status===audienceFilter)&&(!audienceSearch.trim()||ticket.attendee_name.toLowerCase().includes(audienceSearch.trim().toLowerCase())||ticket.ticket_reference.toLowerCase().includes(audienceSearch.trim().toLowerCase())));
  const audiencePageCount = Math.max(1,Math.ceil(filteredAudienceTickets.length/audiencePageSize));
  const currentAudiencePage = Math.min(audiencePage,audiencePageCount);
  const paginatedAudienceTickets = filteredAudienceTickets.slice((currentAudiencePage-1)*audiencePageSize,currentAudiencePage*audiencePageSize);

  const today = new Intl.DateTimeFormat('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date());

  return (
    <>
      <main className="staff-main" id="overview">
        {activeTab === 'overview' && <header className="staff-topbar"><div><p className="staff-eyebrow">MANAGEMENT WORKSPACE</p><h1 className="staff-page-title">Good day{profile?.display_name ? `, ${profile.display_name.split(' ')[0]}` : ''}.</h1><p className="staff-muted">Your operations desk for Artist Playground.</p></div><div className="staff-date">{today}</div></header>}

{activeTab === 'overview' && <section className="staff-section staff-overview" id="overview-dashboard">
          <div className="section-heading overview-heading"><div><h2 className="staff-page-title">Operations overview</h2><p>A live snapshot of your productions, ticket sales, and upcoming performances.</p></div><button type="button" className="outline-button" onClick={()=>void loadOverview()} disabled={overviewLoading}>{overviewLoading?'Refreshing…':'↻ Refresh'}</button></div>
          {overviewError&&<div className="staff-error" role="alert">{overviewError}</div>}
          {overviewLoading && !overview ? (
            <div className="overview-loading">Loading your ticketing overview…</div>
          ) : overview ? (
            <>
            <div className="overview-metrics">
              <article className="overview-metric"><span>Published productions</span><strong>{overview.metrics.active_productions}</strong><small>Currently published shows</small></article>
              <article className="overview-metric"><span>Upcoming performances</span><strong>{overview.metrics.upcoming_performances}</strong><small>Scheduled future performances</small></article>
              <article className="overview-metric"><span>Tickets issued</span><strong>{overview.metrics.tickets_issued.toLocaleString('en-PH')}</strong><small>Issued and valid admission tickets</small></article>
              <article className="overview-metric"><span>Pending bookings · all productions</span><strong>{overview.metrics.pending_bookings}</strong><small>Awaiting payment confirmation</small></article>
              <article className="overview-metric overview-revenue"><span>Paid revenue</span><strong>₱{overview.metrics.paid_revenue.toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2})}</strong><small>Payments with paid status</small></article>
            </div>
            <div className="overview-panel">
              <div className="overview-panel-heading"><div><h3>Upcoming performances</h3><p>Ticket inventory by scheduled performance</p></div><a href="#box-office" onClick={()=>setActiveTab('box-office')}>Open box office →</a></div>
              {overview.upcoming.length? <div className="overview-performance-list">{overview.upcoming.map(item=><article className="overview-performance" key={item.id}>
                <div className="overview-performance-main"><div><strong>{item.title}</strong><span>{new Date(item.starts_at).toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short'})} · {item.venue_name}</span></div><span className="overview-capacity">{item.sold} / {item.capacity} sold</span></div>
                <div className="overview-progress"><span style={{width:(item.capacity?Math.min(100,item.sold/item.capacity*100):0)+'%'}}/></div>
                <div className="overview-performance-foot"><span>{item.sold} sold</span><span>{item.remaining} remaining</span></div>
                {item.categories.length>1&&<div className="overview-categories">{item.categories.map(cat=><span key={cat.name}>{cat.name}: {cat.sold} sold</span>)}</div>}
              </article>)}</div>:<div className="overview-empty">No upcoming published performances. Add a performance in Productions to see it here.</div>}
            </div>
            <div className="overview-panel">
              <div className="overview-panel-heading"><div><h3>Recent bookings</h3><p>Latest customer booking activity</p></div><span>Latest customer booking activity</span></div>
              {overview.recent_bookings.length?<div className="overview-bookings">{overview.recent_bookings.map(b=><div className="overview-booking" key={b.booking_reference}><div><strong>{b.purchaser_name}</strong><span>{b.booking_reference} · {new Date(b.created_at).toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short'})}</span></div><div className="overview-booking-right"><strong>{b.currency} {Number(b.total_amount).toLocaleString('en-PH',{minimumFractionDigits:2})}</strong><span className={'overview-status status-'+b.status}>{b.status.replaceAll('_',' ')}</span></div></div>)}</div>:<div className="overview-empty">No bookings have been recorded yet.</div>}
            </div>
            <p className="overview-updated">Last updated {new Date(overview.generated_at).toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short'})}</p>
          </>
          ) : null}
        </section>}

{activeTab === 'box-office' &&         <section className="staff-section" id="box-office">
          <div className="section-heading"><div><h2 className="staff-page-title">Box office · Cash sale</h2><p>Record an in-person cash purchase and issue tickets against live inventory.</p></div><button type="button" className="outline-button" onClick={() => void loadBoxOfficeOptions()} disabled={boxOfficeLoading}>{boxOfficeLoading ? 'Loading…' : '↻ Refresh performances'}</button></div>
          {boxOfficeError && <div className="staff-error" role="alert">{boxOfficeError}</div>}
          {boxOfficeLoading && <p className="result-muted">Loading published performances…</p>}
          <div className="booking-lookup-panel">
            <form className="cash-sale-form" onSubmit={submitCashSale}>
              <label id="sale-performance-label">Performance</label>
              <div className="cash-sale-picker" data-picker-version="2">
                <button type="button" className={`cash-sale-picker-trigger${performanceMenuOpen ? ' is-open' : ''}`} aria-labelledby="sale-performance-label" aria-haspopup="listbox" aria-expanded={performanceMenuOpen} onClick={() => { setPerformanceMenuOpen(open => !open); setCategoryMenuOpen(false); }}>
                  <span>{currentPerformance ? <><strong>{currentPerformance.production_title}</strong><small>{new Date(currentPerformance.starts_at).toLocaleString()} · {currentPerformance.venue_name}</small></> : 'Choose a performance'}</span><span className="cash-sale-picker-chevron">⌄</span>
                </button>
                {performanceMenuOpen && <div className="cash-sale-picker-menu" role="listbox" aria-label="Available performances">
                  {performances.map(p => <button type="button" role="option" aria-selected={selectedPerformance===p.id} className="cash-sale-picker-option" key={p.id} onClick={() => { setSelectedPerformance(p.id); setSelectedCategory(''); setPerformanceMenuOpen(false); }}>
                    <strong>{p.production_title}</strong><small>{new Date(p.starts_at).toLocaleString()} · {p.venue_name}</small>
                  </button>)}
                </div>}
              </div>
              <label id="sale-category-label">Ticket category</label>
              <div className={`cash-sale-picker${!currentPerformance ? ' is-disabled' : ''}`} data-picker-version="2">
                <button type="button" className={`cash-sale-picker-trigger${categoryMenuOpen ? ' is-open' : ''}`} aria-labelledby="sale-category-label" aria-haspopup="listbox" aria-expanded={categoryMenuOpen} disabled={!currentPerformance} onClick={() => { setCategoryMenuOpen(open => !open); setPerformanceMenuOpen(false); }}>
                  <span>{currentPerformance?.categories.find(category => category.id===selectedCategory) ? <><strong>{currentPerformance.categories.find(category => category.id===selectedCategory)?.name}</strong><small>₱{Number(currentPerformance.categories.find(category => category.id===selectedCategory)?.price).toLocaleString('en-PH',{minimumFractionDigits:2})} · {currentPerformance.categories.find(category => category.id===selectedCategory)?.remaining} remaining</small></> : 'Choose a ticket category'}</span><span className="cash-sale-picker-chevron">⌄</span>
                </button>
                {categoryMenuOpen && <div className="cash-sale-picker-menu" role="listbox" aria-label="Available ticket categories">
                  {currentPerformance?.categories.map(category => <button type="button" role="option" aria-selected={selectedCategory===category.id} className="cash-sale-picker-option" key={category.id} onClick={() => { setSelectedCategory(category.id); setCategoryMenuOpen(false); }}>
                    <strong>{category.name}</strong><small>₱{Number(category.price).toLocaleString('en-PH',{minimumFractionDigits:2})} · {category.remaining} remaining</small>
                  </button>)}
                </div>}
              </div>
              <div className="attendee-heading"><strong>Attendees</strong><button type="button" className="outline-button" disabled={saleAttendees.length>=10} onClick={() => setSaleAttendees(rows => rows.length>=10?rows:[...rows,{full_name:'',birth_date:''}])}>＋ Add another ticket</button></div>
              {saleAttendees.map((attendee,index) => <div className="cash-sale-attendee-card" key={index}><div className="cash-sale-attendee-title"><strong>Ticket {index+1}</strong>{saleAttendees.length>1 && <button type="button" className="remove-attendee" onClick={() => {setSaleAttendees(rows => rows.filter((_,i)=>i!==index));if(selectedPurchaserAttendee===String(index)){setSelectedPurchaserAttendee('');setPurchaserName('');}else if(Number(selectedPurchaserAttendee)>index){setSelectedPurchaserAttendee(String(Number(selectedPurchaserAttendee)-1));}}}>Remove</button>}</div><label htmlFor={`attendee-name-${index}`}>Attendee full name</label><input id={`attendee-name-${index}`} value={attendee.full_name} maxLength={120} onChange={e => {const value=e.target.value;setSaleAttendees(rows => rows.map((row,i)=>i===index?{...row,full_name:value}:row));if(purchaserIsAttendee&&selectedPurchaserAttendee===String(index))setPurchaserName(value);}} required /><label htmlFor={`attendee-birth-${index}`}>Birthday</label><input id={`attendee-birth-${index}`} type="date" max={new Date().toISOString().slice(0,10)} value={attendee.birth_date} onChange={e => setSaleAttendees(rows => rows.map((row,i)=>i===index?{...row,birth_date:e.target.value}:row))} required /></div>)}
              <section className="cash-sale-purchaser"><div className="cash-sale-purchaser-heading"><span className="cash-sale-step">03</span><div><h3>Purchaser details</h3><p>Your booking confirmation and all tickets will be sent to this email.</p></div></div>
                <div className="cash-sale-toggle-row"><label className="cash-sale-toggle-control" aria-label="Purchaser is one of the attendees"><input type="checkbox" checked={purchaserIsAttendee} onChange={e=>{const checked=e.target.checked;setPurchaserIsAttendee(checked);setPurchaserAttendeeMenuOpen(false);if(!checked){setSelectedPurchaserAttendee('');setPurchaserName('');}else{setPurchaserName('');setSelectedPurchaserAttendee('');}}}/><span className="cash-sale-toggle-track" aria-hidden="true"><i/></span></label><span className="cash-sale-toggle-text">Purchaser is one of the attendees</span></div>
                {purchaserIsAttendee && <div className="cash-sale-purchaser-picker"><label>Select attendee to autofill purchaser name</label><div className="cash-sale-picker"><button type="button" className={`cash-sale-picker-trigger${purchaserAttendeeMenuOpen?' is-open':''}`} aria-haspopup="listbox" aria-expanded={purchaserAttendeeMenuOpen} onClick={()=>setPurchaserAttendeeMenuOpen(open=>!open)}><span>{selectedPurchaserAttendee!==''?saleAttendees[Number(selectedPurchaserAttendee)]?.full_name||`Ticket ${Number(selectedPurchaserAttendee)+1}`:'Select an attendee to autofill'}</span><span className="cash-sale-picker-chevron">⌄</span></button>{purchaserAttendeeMenuOpen&&<div className="cash-sale-picker-menu" role="listbox" aria-label="Select purchaser attendee">{saleAttendees.map((attendee,index)=><button type="button" role="option" aria-selected={selectedPurchaserAttendee===String(index)} className="cash-sale-picker-option" key={index} disabled={!attendee.full_name.trim()} onClick={()=>{setSelectedPurchaserAttendee(String(index));setPurchaserName(attendee.full_name);setPurchaserAttendeeMenuOpen(false);}}><strong>{attendee.full_name.trim()||`Ticket ${index+1} — enter attendee name first`}</strong></button>)}</div>}</div></div>}
                <label htmlFor="purchaser-name">Full name</label><input id="purchaser-name" value={purchaserName} onChange={e=>setPurchaserName(e.target.value)} maxLength={120} required readOnly={purchaserIsAttendee} className={purchaserIsAttendee?'is-autofilled':''}/>
                <label htmlFor="purchaser-email">Email address</label><input id="purchaser-email" type="email" value={purchaserEmail} onChange={e=>setPurchaserEmail(e.target.value)} maxLength={254} autoComplete="email" required/>
                <label htmlFor="confirm-purchaser-email">Confirm email address</label><input id="confirm-purchaser-email" type="email" value={confirmPurchaserEmail} onChange={e=>setConfirmPurchaserEmail(e.target.value)} maxLength={254} autoComplete="off" onPaste={e=>e.preventDefault()} onCopy={e=>e.preventDefault()} onCut={e=>e.preventDefault()} required/>
              </section>
              <div className="cash-sale-total"><span>Cash sale total</span><strong>₱{saleTotal.toLocaleString('en-PH',{minimumFractionDigits:2})}</strong></div>
              <button className="primary-button" type="submit" disabled={saleLoading || !selectedCategory}>{saleLoading?'Recording cash sale…':'Confirm cash received & issue tickets'}</button>
            </form>
            {saleMessage && <p className="booking-message" role="status">{saleMessage}</p>}
            {saleReceipt && <div className="sale-receipt"><div className="result-label">SALE CONFIRMED</div><h3>{saleReceipt.booking_reference}</h3><p>{saleReceipt.ticket_count} ticket(s) · ₱{Number(saleReceipt.subtotal).toLocaleString('en-PH',{minimumFractionDigits:2})}</p>{saleReceipt.tickets.map(ticket=><div className="payment-result" key={ticket.ticket_reference}><span>{ticket.attendee_name}</span><strong>{ticket.ticket_reference}</strong></div>)}</div>}
            {!boxOfficeLoading && !boxOfficeError && !performances.length && <p className="result-muted">No published upcoming performances with available ticket inventory are open for box-office sales.</p>}
          </div>
        </section>}
{activeTab === 'scanner' && <section className="staff-section" id="scanner">
          <div className="section-heading"><div><h2 className="staff-page-title">Ticket scanner</h2><p>Scan the ticket. Its show and attendee details load automatically before admission is recorded.</p></div></div>
          <div className="booking-lookup-panel">
            <form className="cash-sale-form" onSubmit={submitTicketScan}>
              <div className="scanner-camera"><video ref={videoRef} playsInline muted aria-label="Ticket QR camera preview" />
                <div className="scanner-camera-actions"><button type="button" className="outline-button scan-start-button" onClick={startQrCamera}>Scan QR</button><button type="button" className="outline-button" onClick={stopQrCamera}>Stop camera</button></div>
              </div>
              <label htmlFor="ticket-credential">Or enter ticket reference / QR value</label>
              <input id="ticket-credential" value={scanCredential} onChange={e=>{setScanCredential(e.target.value);setScanResult(null);}} placeholder="Scan QR code or enter ticket reference" maxLength={512} required />
              <button className="outline-button" type="submit" disabled={scanLoading||!scanCredential.trim()}>{scanLoading?'Checking ticket…':'Look up ticket'}</button>
            </form>
            {cameraMessage&&<p className="booking-message" role="status">{cameraMessage}</p>}
            {scanResult&&<div className={`scan-result scan-${scanResult.result}`} role="status">
              <span className="result-label">TICKET · {scanResult.result.replaceAll('_',' ').toUpperCase()}</span><h3>{scanResult.production_title||'Ticket details unavailable'}</h3>
              <div className="scan-ticket-facts">
                <div><small>ATTENDEE</small><strong>{scanResult.attendee_name||'—'}</strong></div>
                <div><small>BIRTHDATE</small><strong>{scanResult.birth_date?new Date(`${scanResult.birth_date}T00:00:00`).toLocaleDateString('en-PH',{year:'numeric',month:'long',day:'numeric'}):'—'}</strong></div>
                <div><small>TICKET CATEGORY</small><strong>{scanResult.ticket_category||'—'}</strong></div>
                <div><small>PERFORMANCE</small><strong>{scanResult.starts_at?new Date(scanResult.starts_at).toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short'}):'—'}</strong></div>
                <div><small>VENUE</small><strong>{scanResult.venue_name||'—'}</strong></div>
                <div><small>TICKET REFERENCE</small><strong>{scanResult.ticket_reference||'—'}</strong></div>
              </div>
              {scanResult.result==='ready'&&<button type="button" className="primary-button scan-clock-in" onClick={clockInTicket} disabled={scanLoading}>{scanLoading?'Recording admission…':'Clock in attendee'}</button>}
              {['ready','unpaid','wrong_performance'].includes(scanResult.result)&&<button type="button" className="outline-button scan-deny-entry" onClick={denyTicketEntry} disabled={scanLoading}>Deny entry</button>}
              {scanResult.result==='denied'&&<p className="scan-denied">Entry denied by management. Ticket remains valid for its assigned show.</p>}
              {scanResult.result==='accepted'&&<p className="scan-clocked-in">✓ Attendee successfully clocked in.</p>}
            </div>}
          </div>

        </section>}
{activeTab === 'audience' && <section className="staff-section" id="audience">
          <div className="section-heading audience-monitor-heading"><div><h2 className="staff-page-title">Audience monitor</h2><p>See who has entered and who is still outside for each performance.</p></div>
            <button type="button" className="outline-button" onClick={()=>audiencePerformanceId&&void loadAudience(audiencePerformanceId)} disabled={audienceLoading||!audiencePerformanceId}>{audienceLoading?'Refreshing…':'Refresh'}</button></div>
          <section className="booking-lookup-panel audience-monitor" aria-label="Audience attendance">
            <label id="audience-performance-label">Performance</label>
            <div className="cash-sale-picker audience-performance-picker">
              <button type="button" className={`cash-sale-picker-trigger${audienceMenuOpen?' is-open':''}`} aria-labelledby="audience-performance-label" aria-haspopup="listbox" aria-expanded={audienceMenuOpen} onClick={()=>setAudienceMenuOpen(open=>!open)}>
                <span>{audiencePerformances.find(item=>item.id===audiencePerformanceId)?<><strong>{audiencePerformances.find(item=>item.id===audiencePerformanceId)!.production_title}</strong><small>{new Date(audiencePerformances.find(item=>item.id===audiencePerformanceId)!.starts_at).toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short'})} · {audiencePerformances.find(item=>item.id===audiencePerformanceId)!.venue_name}</small></>:'Select a performance'}</span>
                <span className="cash-sale-picker-chevron">⌄</span>
              </button>
              {audienceMenuOpen&&<div className="cash-sale-picker-menu" role="listbox" aria-labelledby="audience-performance-label">
                {audiencePerformances.map(item=><button type="button" role="option" aria-selected={audiencePerformanceId===item.id} className="cash-sale-picker-option" key={item.id} onClick={()=>{setAudiencePerformanceId(item.id);setAudienceMenuOpen(false);}}>
                  <strong>{item.production_title}</strong><small>{new Date(item.starts_at).toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short'})} · {item.venue_name}</small>
                </button>)}
              </div>}
            </div>
            {audienceError&&<p className="booking-message" role="alert">{audienceError}</p>}
            {!audiencePerformances.length&&!audienceError&&<p className="result-muted">No performances are available yet.</p>}
            {audienceData&&audienceData.performance.id===audiencePerformanceId&&<>
              <div className="audience-count-grid">
                <div className="audience-count-card"><small>TICKETS / ATTENDEES</small><strong>{audienceData.totals.total}</strong></div>
                <div className="audience-count-card audience-inside"><small>INSIDE THE THEATER</small><strong>{audienceData.totals.inside}</strong></div>
                <div className="audience-count-card audience-outside"><small>NOT YET INSIDE</small><strong>{audienceData.totals.not_inside}</strong></div>
              </div>
              <div className="audience-list-tools"><input aria-label="Search attendees" value={audienceSearch} onChange={e=>{setAudienceSearch(e.target.value);setAudiencePage(1);}} placeholder="Search attendee or ticket reference" />
                <div className="audience-filters" role="group" aria-label="Filter attendees">
                  <button type="button" className={audienceFilter==='all'?'active':''} onClick={()=>{setAudienceFilter('all');setAudiencePage(1);}}>All ({audienceData.totals.total})</button>
                  <button type="button" className={audienceFilter==='inside'?'active':''} onClick={()=>{setAudienceFilter('inside');setAudiencePage(1);}}>Inside ({audienceData.totals.inside})</button>
                  <button type="button" className={audienceFilter==='not_inside'?'active':''} onClick={()=>{setAudienceFilter('not_inside');setAudiencePage(1);}}>Not yet inside ({audienceData.totals.not_inside})</button>
                </div></div>
              <div className="audience-ticket-list">{paginatedAudienceTickets.map(ticket=><div className="audience-ticket-row" key={ticket.ticket_id}>
                <div className="audience-ticket-person"><strong>{ticket.attendee_name}</strong><small>{ticket.ticket_reference} · {ticket.ticket_category}</small></div>
                <div className="audience-ticket-status"><span className={ticket.status==='inside'?'inside':'outside'}>{ticket.status==='inside'?'Inside':'Not yet inside'}</span>{ticket.redeemed_at&&<small>{new Date(ticket.redeemed_at).toLocaleTimeString('en-PH',{hour:'2-digit',minute:'2-digit'})}</small>}</div>
              </div>)}
              {!audienceData.tickets.length&&<p className="result-muted">No valid paid tickets have been issued for this performance.</p>}
              {audienceData.tickets.length>0&&!filteredAudienceTickets.length&&<p className="result-muted">No attendees match your search or selected filter.</p>}</div>
              {filteredAudienceTickets.length>0&&<div className="audience-pagination" aria-label="Audience pagination">
                <span>Showing {(currentAudiencePage-1)*audiencePageSize+1}–{Math.min(currentAudiencePage*audiencePageSize,filteredAudienceTickets.length)} of {filteredAudienceTickets.length}</span>
                <div><button type="button" onClick={()=>setAudiencePage(page=>Math.max(1,page-1))} disabled={currentAudiencePage===1}>Previous</button><span>Page {currentAudiencePage} of {audiencePageCount}</span><button type="button" onClick={()=>setAudiencePage(page=>Math.min(audiencePageCount,page+1))} disabled={currentAudiencePage===audiencePageCount}>Next</button></div>
              </div>}
              <p className="audience-updated">Auto-refreshes every 10 seconds · Last updated {new Date(audienceData.refreshed_at).toLocaleTimeString('en-PH')}</p>
            </>}
          </section>
        </section>}
{activeTab === 'reports' && <section className="staff-section" id="reports">
          <div className="section-heading reports-heading">
            <div><h2 className="staff-page-title">Production &amp; performance reports</h2><p>Track paid revenue, ticket sales, and recorded admissions from actual booking and scanner transactions.</p></div>
            <div className="reports-heading-actions">
              <button type="button" className="outline-button" onClick={()=>void loadReports()} disabled={reportsLoading}>{reportsLoading?'Refreshing…':'Refresh reports'}</button>
              <button type="button" className="primary-button reports-export-button" onClick={exportReportsToExcel} disabled={!reports || reportsLoading}>↓ Export Excel</button>
            </div>
          </div>
          <div className="reports-filters">
            <div className="reports-production-field">
              <span className="reports-production-label" id="reports-production-label">Production</span>
              <div className="reports-production-picker">
                <button
                  type="button"
                  className="reports-production-trigger"
                  aria-labelledby="reports-production-label"
                  aria-haspopup="listbox"
                  aria-expanded={reportsProductionMenuOpen}
                  aria-controls="reports-production-options"
                  onClick={()=>setReportsProductionMenuOpen(open=>!open)}
                  onKeyDown={e=>{if(e.key==='Escape')setReportsProductionMenuOpen(false);}}
                  disabled={reportsLoading}
                >
                  <span>{reportsProductionId ? reports?.available_productions.find(item=>item.id===reportsProductionId)?.title || 'Selected production' : 'All productions'}</span>
                  <span className="reports-production-chevron" aria-hidden="true">⌄</span>
                </button>
                {reportsProductionMenuOpen && <div className="reports-production-options" id="reports-production-options" role="listbox" aria-labelledby="reports-production-label">
                  <button type="button" role="option" aria-selected={!reportsProductionId} className={!reportsProductionId?'selected':''} onClick={()=>{setReportsProductionId('');setReportsProductionMenuOpen(false);}}>All productions</button>
                  {(reports?.available_productions ?? []).map(production => <button type="button" role="option" aria-selected={reportsProductionId===production.id} className={reportsProductionId===production.id?'selected':''} key={production.id} onClick={()=>{setReportsProductionId(production.id);setReportsProductionMenuOpen(false);}}>{production.title}</button>)}
                </div>}
              </div>
            </div>
            <button type="button" className="primary-button" onClick={()=>void loadReports(reportsProductionId)} disabled={reportsLoading}>Apply production</button>
          </div>
          {reportsError && <p className="booking-message reports-error" role="alert">{reportsError}</p>}
          {reportsLoading && !reports && <p className="result-muted">Loading sales and attendance data…</p>}
          {reports && <>
            <p className="reports-updated">Data generated {new Date(reports.generated_at).toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short'})} · {reports.filters.production_id ? `Production: ${reports.available_productions.find(item=>item.id===reports.filters.production_id)?.title || 'Selected production'}` : 'All productions'}</p>
            <div className="overview-metrics reports-metrics">
              <article className="overview-metric"><span>Gross ticket sales</span><strong>₱{Number(reports.metrics.gross_ticket_sales).toLocaleString('en-PH',{minimumFractionDigits:2})}</strong><small>Total ticket value before refunds</small></article>
              <article className="overview-metric"><span>Successful refunds</span><strong>₱{Number(reports.metrics.successful_refunds).toLocaleString('en-PH',{minimumFractionDigits:2})}</strong><small>Refunds completed for this production</small></article>
              <article className="overview-metric overview-revenue"><span>Net ticket sales</span><strong>₱{Number(reports.metrics.net_ticket_sales).toLocaleString('en-PH',{minimumFractionDigits:2})}</strong><small>Gross ticket sales less refunds</small></article>
              <article className="overview-metric"><span>Tickets sold</span><strong>{reports.metrics.tickets_sold.toLocaleString('en-PH')}</strong><small>Including tickets later refunded</small></article>
              <article className="overview-metric"><span>Admissions</span><strong>{reports.metrics.admissions.toLocaleString('en-PH')}</strong><small>Attendance rate for completed performances: {reports.metrics.completed_show_attendance_rate===null?'—':`${reports.metrics.completed_show_attendance_rate}%`}</small></article>
            </div>
            <section className="overview-panel">
              <div className="overview-panel-heading"><div><h3>Production sales summary</h3><p>Lifetime ticket sales grouped by production</p></div></div>
              {reports.productions.length ? reports.productions.map(item=><article className="reports-production-row" key={item.production_id}><div><strong>{item.title}</strong><span>{item.tickets_sold} tickets sold · {item.admissions} admissions recorded</span></div><strong>₱{Number(item.ticket_value).toLocaleString('en-PH',{minimumFractionDigits:2})}</strong></article>) : <p className="result-muted">No ticket sales recorded for this production.</p>}
            </section>
            <section className="overview-panel reports-performance-panel">
              <div className="overview-panel-heading"><div><h3>Individual performances</h3><p>Ticket sales and scanned admissions by scheduled performance</p></div></div>
              {reports.performances.length ? <div className="reports-table-wrap"><table className="reports-table"><thead><tr><th>Production / performance</th><th>Date &amp; venue</th><th>Tickets sold</th><th>Admissions</th><th>Ticket value</th></tr></thead><tbody>{reports.performances.map(item=><tr key={item.id}><td><strong>{item.title}</strong><small>{item.status.replaceAll('_',' ')}</small></td><td>{new Date(item.starts_at).toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short'})}<small>{item.venue_name}</small></td><td>{item.tickets_sold}</td><td>{item.admissions}</td><td>₱{Number(item.ticket_value).toLocaleString('en-PH',{minimumFractionDigits:2})}</td></tr>)}</tbody></table></div> : <p className="result-muted">No performance ticket activity recorded for this production.</p>}
            </section>
            <p className="reports-footnote">This is a lifetime production report, not a daily sales report. Gross ticket sales use ticket category prices for tickets sold, including tickets later refunded. Net ticket sales subtract refunds marked succeeded. Admissions count tickets successfully clocked in by staff.</p>
          </>}
        </section>}

        {activeTab === 'refunds' && <section className="staff-section" id="refunds">
          <div className="section-heading"><div><h2 className="staff-page-title">Refund requests</h2><p>Refunds apply to the entire booking and payment only. Partial ticket refunds are not supported.</p></div><button type="button" className="outline-button" onClick={()=>void loadRefunds()} disabled={refundLoading}>{refundLoading?'Refreshing…':'Refresh'}</button></div>
          {refundMessage && <p className="booking-message" role="status">{refundMessage}</p>}
          {bookingResult && <div className="booking-lookup-panel refund-request-panel"><h3>Request a full-booking refund</h3><p className="result-muted">Booking {bookingResult.booking.booking_reference} · {bookingResult.booking.purchaser_name}</p>
            {bookingResult.payments.filter(p=>p.status==='paid').map(p=><div className="refund-payment-option" key={p.id}><span>{p.method.toUpperCase()} · {p.currency} {Number(p.amount).toLocaleString('en-PH',{minimumFractionDigits:2})} · {p.status}</span><button type="button" className="outline-button" disabled={refundLoading||!refundReason.trim()} onClick={()=>void submitRefundRequest(p.id)}>Submit full refund request</button></div>)}
            {!bookingResult.payments.some(p=>p.status==='paid') && <p className="result-muted">This booking has no verified paid transaction eligible for a refund request.</p>}
            <label htmlFor="refund-reason">Reason for refund request</label><textarea id="refund-reason" value={refundReason} onChange={e=>setRefundReason(e.target.value)} placeholder="Explain why the full booking should be refunded" rows={3} maxLength={1000}/>
            <p className="result-muted">Search a booking in the Bookings tab first. Only verified paid payments can be requested.</p>
          </div>}
          {refundLoading && !refunds.length ? <p className="result-muted">Loading refund requests…</p> : refunds.length ? <div className="payment-desk-list">{refunds.map(r=><article className="payment-desk-row" key={r.id}>
            <div className="payment-desk-main"><div><strong>{r.booking_reference}</strong><span>{r.purchaser_name} · {r.purchaser_email}</span></div><strong>{r.currency} {Number(r.amount).toLocaleString('en-PH',{minimumFractionDigits:2})}</strong></div>
            <div className="payment-desk-meta"><span className="status-pill">{r.status.replaceAll('_',' ')}</span><span>{r.payment_method.toUpperCase()} · {r.provider}</span><span>Payment: {r.payment_status}</span><span>{new Date(r.requested_at).toLocaleString()}</span></div>
            <p className="payment-ref">Reason: {r.reason}</p>
            {profile?.role==='system_admin' && r.status==='requested' && <div className="scanner-camera-actions"><button type="button" className="outline-button" disabled={refundLoading} onClick={()=>void reviewRefund(r.id,'approved')}>Approve request</button><button type="button" className="outline-button" disabled={refundLoading} onClick={()=>void reviewRefund(r.id,'rejected')}>Reject request</button></div>}
          </article>)}</div> : <p className="result-muted">No refund requests have been submitted.</p>}
          <div className="workflow-note"><span>ⓘ</span><div><strong>Approval is not a completed refund</strong><p>Approval records the company decision only. PayMongo processing is not connected yet; cash must actually be returned before completion. Tickets remain valid until a verified refund completion is recorded.</p></div></div>
        </section>}
        <footer className="staff-footer">Artist Playground · Internal management workspace</footer>
      </main>

      
    </>
  );
}
