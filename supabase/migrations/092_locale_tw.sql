-- ============================================================
-- 092_locale_tw.sql
-- Allow Traditional Chinese (locale code 'tw', URL /tw/) in every locale CHECK constraint.
-- Apply BEFORE the /tw/ pages go live: a lead, waitlist or alert sent from /tw/ is rejected until then.
-- Idempotent: drops and recreates each constraint with the 5-locale list.
-- ============================================================

alter table if exists public.aggregator_sales drop constraint if exists aggregator_sales_locale_check;
alter table if exists public.aggregator_sales add  constraint aggregator_sales_locale_check check (locale in ('en','ja','ko','zh','tw'));

alter table if exists public.aggregator_submissions drop constraint if exists aggregator_submissions_locale_check;
alter table if exists public.aggregator_submissions add  constraint aggregator_submissions_locale_check check (locale in ('en','ja','ko','zh','tw'));

alter table if exists public.downloads drop constraint if exists downloads_locale_check;
alter table if exists public.downloads add  constraint downloads_locale_check check (locale in ('en','ja','ko','zh','tw'));

alter table if exists public.insight_translations drop constraint if exists insight_translations_locale_check;
alter table if exists public.insight_translations add  constraint insight_translations_locale_check check (locale in ('en','ja','ko','zh','tw'));

alter table if exists public.leads drop constraint if exists leads_locale_check;
alter table if exists public.leads add  constraint leads_locale_check check (locale in ('en','ja','ko','zh','tw'));

alter table if exists public.purchases drop constraint if exists purchases_locale_check;
alter table if exists public.purchases add  constraint purchases_locale_check check (locale in ('en','ja','ko','zh','tw'));

alter table if exists public.report_translations drop constraint if exists report_translations_locale_check;
alter table if exists public.report_translations add  constraint report_translations_locale_check check (locale in ('en','ja','ko','zh','tw'));

alter table if exists public.waitlist drop constraint if exists waitlist_locale_check;
alter table if exists public.waitlist add  constraint waitlist_locale_check check (locale in ('en','ja','ko','zh','tw'));

alter table if exists public.topic_requests drop constraint if exists topic_requests_locale_check;
alter table if exists public.topic_requests add  constraint topic_requests_locale_check check (locale in ('en','ja','ko','zh','tw'));

alter table if exists public.expert_transcript_translations drop constraint if exists expert_transcript_translations_locale_check;
alter table if exists public.expert_transcript_translations add  constraint expert_transcript_translations_locale_check check (locale in ('en','ja','ko','zh','tw'));

alter table if exists public.content_fulltext_reports drop constraint if exists content_fulltext_reports_locale_check;
alter table if exists public.content_fulltext_reports add  constraint content_fulltext_reports_locale_check check (locale in ('en','ja','ko','zh','tw'));

alter table if exists public.report_alerts drop constraint if exists report_alerts_locale_check;
alter table if exists public.report_alerts add  constraint report_alerts_locale_check check (locale in ('en','ja','ko','zh','tw'));

alter table if exists public.summary_requests drop constraint if exists summary_requests_locale_check;
alter table if exists public.summary_requests add  constraint summary_requests_locale_check check (locale in ('en','ja','ko','zh','tw'));
