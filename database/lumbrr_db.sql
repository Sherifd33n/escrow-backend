-- phpMyAdmin SQL Dump
-- version 5.2.3
-- https://www.phpmyadmin.net/
--
-- Host: 127.0.0.1
-- Generation Time: Dec 24, 2026 at 08:24 AM
-- Server version: 10.11.20-MariaDB
-- PHP Version: 8.2.37

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `lumbrr_db`
--

-- --------------------------------------------------------

--
-- Table structure for table `acceptance_criteria`
--

CREATE TABLE `acceptance_criteria` (
  `id` int(11) NOT NULL,
  `scope_item_id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `criterion_id` varchar(50) NOT NULL,
  `description` text NOT NULL,
  `required` tinyint(1) NOT NULL DEFAULT 1,
  `critical` tinyint(1) NOT NULL DEFAULT 0,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `agreement_acceptances`
--

CREATE TABLE `agreement_acceptances` (
  `id` int(11) NOT NULL,
  `agreement_version_id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `organisation_id` int(11) DEFAULT NULL,
  `signer_role` varchar(40) NOT NULL,
  `content_hash` char(64) NOT NULL,
  `consent_text` text NOT NULL,
  `ip_address` varchar(64) DEFAULT NULL,
  `user_agent` varchar(255) DEFAULT NULL,
  `accepted_at_utc` varchar(40) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `agreement_esign_envelopes`
--

CREATE TABLE `agreement_esign_envelopes` (
  `id` int(11) NOT NULL,
  `agreement_version_id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `esign_provider` varchar(60) NOT NULL DEFAULT 'internal_click_accept',
  `external_envelope_id` varchar(160) DEFAULT NULL,
  `signers_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`signers_json`)),
  `status` enum('sent','completed','declined','voided') NOT NULL DEFAULT 'sent',
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `agreement_versions`
--

CREATE TABLE `agreement_versions` (
  `id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `version_number` int(11) NOT NULL DEFAULT 1,
  `amendment_number` int(11) NOT NULL DEFAULT 0,
  `author_id` int(11) NOT NULL,
  `content_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`content_json`)),
  `diff_summary` text DEFAULT NULL,
  `content_hash` char(64) NOT NULL,
  `fee_snapshot_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`fee_snapshot_json`)),
  `agreement_timezone` varchar(64) NOT NULL DEFAULT 'UTC',
  `is_ai_draft` tinyint(1) NOT NULL DEFAULT 0,
  `status` enum('draft','in_review','accepted','superseded','rejected','expired') NOT NULL DEFAULT 'in_review',
  `mutually_accepted_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `ai_audits`
--

CREATE TABLE `ai_audits` (
  `id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `milestone_id` int(11) DEFAULT NULL,
  `submission_id` int(11) DEFAULT NULL,
  `audited_by` int(11) NOT NULL,
  `score` int(11) NOT NULL DEFAULT 0,
  `status` varchar(50) NOT NULL,
  `risk` varchar(50) NOT NULL,
  `risk_score` int(11) NOT NULL DEFAULT 0,
  `summary` text NOT NULL,
  `recommendation` text NOT NULL,
  `checks_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`checks_json`)),
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `release_eligible` tinyint(1) NOT NULL DEFAULT 0,
  `release_decision` varchar(50) NOT NULL DEFAULT 'blocked',
  `release_blockers_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`release_blockers_json`)),
  `audit_version` varchar(20) NOT NULL DEFAULT '3.0',
  `snapshot_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`snapshot_json`))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `ai_dispute_analyses`
--

CREATE TABLE `ai_dispute_analyses` (
  `id` int(11) NOT NULL,
  `dispute_id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `analysis_version` int(11) NOT NULL DEFAULT 1,
  `recommendation` varchar(50) NOT NULL,
  `confidence_score` int(11) NOT NULL DEFAULT 0,
  `summary` text DEFAULT NULL,
  `contract_analysis` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`contract_analysis`)),
  `evidence_evaluation` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`evidence_evaluation`)),
  `findings` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`findings`)),
  `fault_attribution` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`fault_attribution`)),
  `recommended_split` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`recommended_split`)),
  `reasoning` text DEFAULT NULL,
  `risk_factors` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`risk_factors`)),
  `suggested_action` text DEFAULT NULL,
  `model_used` varchar(100) DEFAULT NULL,
  `tokens_used` int(11) DEFAULT 0,
  `admin_override` tinyint(1) DEFAULT 0,
  `admin_decision` varchar(50) DEFAULT NULL,
  `admin_feedback` text DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `ai_gateway_logs`
--

CREATE TABLE `ai_gateway_logs` (
  `id` bigint(20) NOT NULL,
  `user_id` int(11) NOT NULL,
  `feature` varchar(60) NOT NULL,
  `model_version` varchar(120) NOT NULL,
  `input_hash` char(64) NOT NULL,
  `redactions_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`redactions_json`)),
  `estimated_cost_micros` bigint(20) NOT NULL DEFAULT 0,
  `advisory_label` varchar(60) NOT NULL DEFAULT 'AI-generated, advisory',
  `feedback_rating` enum('helpful','unhelpful','inaccurate','hallucination') DEFAULT NULL,
  `feedback_comment` text DEFAULT NULL,
  `status` enum('completed','blocked','failed') NOT NULL DEFAULT 'completed',
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `ai_usage`
--

CREATE TABLE `ai_usage` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `feature` varchar(50) NOT NULL,
  `transaction_id` int(11) DEFAULT NULL,
  `metadata` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`metadata`)),
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `analyzer_results`
--

CREATE TABLE `analyzer_results` (
  `id` int(11) NOT NULL,
  `audit_job_id` int(11) NOT NULL,
  `analyzer_name` varchar(50) NOT NULL,
  `analyzer_version` varchar(20) NOT NULL DEFAULT '1.0.0',
  `status` varchar(50) NOT NULL DEFAULT 'completed',
  `findings_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`findings_json`)),
  `limitations_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`limitations_json`)),
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `api_keys`
--

CREATE TABLE `api_keys` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `name` varchar(100) NOT NULL DEFAULT 'Default API Key',
  `public_key` varchar(100) NOT NULL,
  `secret_key` varchar(255) NOT NULL,
  `environment` enum('test','live') NOT NULL DEFAULT 'test',
  `webhook_url` varchar(500) DEFAULT NULL,
  `webhook_secret` varchar(100) DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `rate_limit_per_min` int(11) NOT NULL DEFAULT 120,
  `last_used_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `approval_requests`
--

CREATE TABLE `approval_requests` (
  `id` int(11) NOT NULL,
  `action_type` varchar(80) NOT NULL,
  `resource_type` varchar(80) NOT NULL,
  `resource_id` varchar(120) DEFAULT NULL,
  `payload_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`payload_json`)),
  `reason` text NOT NULL,
  `amount_minor` bigint(20) DEFAULT NULL,
  `currency` varchar(3) DEFAULT NULL,
  `requested_by` int(11) NOT NULL,
  `approved_by` int(11) DEFAULT NULL,
  `decision_reason` text DEFAULT NULL,
  `status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `decided_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `audit_jobs`
--

CREATE TABLE `audit_jobs` (
  `id` int(11) NOT NULL,
  `job_id` varchar(100) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `milestone_id` int(11) DEFAULT NULL,
  `submission_id` int(11) DEFAULT NULL,
  `user_id` int(11) NOT NULL,
  `status` enum('queued','processing','completed','failed','cancelled','manual_review_required') NOT NULL DEFAULT 'queued',
  `phase` varchar(50) NOT NULL DEFAULT 'queued',
  `progress` int(11) NOT NULL DEFAULT 0,
  `current_task` varchar(255) DEFAULT NULL,
  `worker_id` varchar(100) DEFAULT NULL,
  `claimed_at` timestamp NULL DEFAULT NULL,
  `started_at` timestamp NULL DEFAULT NULL,
  `completed_at` timestamp NULL DEFAULT NULL,
  `retry_count` int(11) NOT NULL DEFAULT 0,
  `max_retries` int(11) NOT NULL DEFAULT 3,
  `last_error` text DEFAULT NULL,
  `next_retry_at` timestamp NULL DEFAULT NULL,
  `idempotency_key` varchar(255) DEFAULT NULL,
  `audit_id` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `audit_logs`
--

CREATE TABLE `audit_logs` (
  `id` bigint(20) NOT NULL,
  `actor_id` int(11) DEFAULT NULL,
  `actor_role` varchar(50) NOT NULL DEFAULT 'system',
  `action` varchar(120) NOT NULL,
  `resource_type` varchar(80) NOT NULL,
  `resource_id` varchar(120) DEFAULT NULL,
  `reason` text DEFAULT NULL,
  `before_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`before_json`)),
  `after_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`after_json`)),
  `request_id` varchar(64) NOT NULL,
  `ip_address` varchar(64) DEFAULT NULL,
  `prev_hash` char(64) NOT NULL,
  `entry_hash` char(64) NOT NULL,
  `created_at_iso` varchar(40) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `audit_snapshots`
--

CREATE TABLE `audit_snapshots` (
  `id` int(11) NOT NULL,
  `snapshot_id` varchar(100) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `milestone_id` int(11) DEFAULT NULL,
  `submission_id` int(11) DEFAULT NULL,
  `audit_type` enum('milestone','final') NOT NULL DEFAULT 'milestone',
  `scope_locked` tinyint(1) NOT NULL DEFAULT 0,
  `requirements_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`requirements_json`)),
  `submission_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`submission_json`)),
  `evidence_hashes_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`evidence_hashes_json`)),
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `bank_accounts`
--

CREATE TABLE `bank_accounts` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `account_holder_name` varchar(255) NOT NULL,
  `bank_name` varchar(255) NOT NULL,
  `bank_code` varchar(20) NOT NULL,
  `account_number` varchar(20) NOT NULL,
  `recipient_code` varchar(100) DEFAULT NULL,
  `is_verified` tinyint(1) NOT NULL DEFAULT 0,
  `is_default` tinyint(1) NOT NULL DEFAULT 0,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `chargeback_cases`
--

CREATE TABLE `chargeback_cases` (
  `id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `payment_reference` varchar(160) DEFAULT NULL,
  `amount_minor` bigint(20) NOT NULL,
  `currency` varchar(3) NOT NULL DEFAULT 'USD',
  `reason_code` varchar(120) DEFAULT NULL,
  `response_deadline` timestamp NULL DEFAULT NULL,
  `status` enum('open','evidence_submitted','won','lost') NOT NULL DEFAULT 'open',
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `communication_access_logs`
--

CREATE TABLE `communication_access_logs` (
  `id` bigint(20) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `staff_user_id` int(11) NOT NULL,
  `staff_role` varchar(50) NOT NULL,
  `justification` text NOT NULL,
  `ip_address` varchar(64) DEFAULT NULL,
  `accessed_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `compliance_cases`
--

CREATE TABLE `compliance_cases` (
  `id` int(11) NOT NULL,
  `case_type` enum('edd','sanctions_pep','sar_str','fraud_hold') NOT NULL DEFAULT 'edd',
  `user_id` int(11) DEFAULT NULL,
  `transaction_id` int(11) DEFAULT NULL,
  `summary` text NOT NULL,
  `risk_score` int(11) NOT NULL DEFAULT 0,
  `imposed_by` int(11) NOT NULL,
  `lifted_by` int(11) DEFAULT NULL,
  `resolution_note` text DEFAULT NULL,
  `status` enum('open','escalated','cleared','reported') NOT NULL DEFAULT 'open',
  `resolved_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `contact_messages`
--

CREATE TABLE `contact_messages` (
  `id` int(10) UNSIGNED NOT NULL,
  `first_name` varchar(100) NOT NULL,
  `last_name` varchar(100) NOT NULL,
  `email` varchar(254) NOT NULL,
  `topic` varchar(150) NOT NULL,
  `message` text NOT NULL,
  `status` enum('new','read','replied','spam') NOT NULL DEFAULT 'new',
  `ip_address` varchar(64) DEFAULT NULL,
  `user_agent` varchar(255) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `disputes`
--

CREATE TABLE `disputes` (
  `id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `filed_by` int(11) NOT NULL,
  `reason` longtext NOT NULL,
  `evidence` longtext DEFAULT NULL,
  `status` enum('filed','under_review','resolved') NOT NULL DEFAULT 'filed',
  `resolution` longtext DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `dispute_appeals`
--

CREATE TABLE `dispute_appeals` (
  `id` int(11) NOT NULL,
  `dispute_id` int(11) NOT NULL,
  `appellant_id` int(11) NOT NULL,
  `grounds` enum('procedural_error','new_material_evidence') NOT NULL,
  `explanation` text NOT NULL,
  `new_evidence_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`new_evidence_json`)),
  `senior_officer_id` int(11) DEFAULT NULL,
  `decision_reasoning` text DEFAULT NULL,
  `status` enum('open','upheld','overturned','remanded') NOT NULL DEFAULT 'open',
  `decided_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `dispute_evidence_items`
--

CREATE TABLE `dispute_evidence_items` (
  `id` bigint(20) NOT NULL,
  `dispute_id` int(11) NOT NULL,
  `submitted_by` int(11) NOT NULL,
  `party_role` varchar(40) NOT NULL,
  `summary` text NOT NULL,
  `attachments_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`attachments_json`)),
  `agreement_clause_ref` varchar(120) DEFAULT NULL,
  `evidence_hash` char(64) NOT NULL,
  `submitted_at_utc` varchar(40) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `evidence_chunks`
--

CREATE TABLE `evidence_chunks` (
  `id` int(11) NOT NULL,
  `chunk_id` varchar(100) NOT NULL,
  `evidence_item_id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `source_type` varchar(50) NOT NULL,
  `source_location` varchar(255) DEFAULT NULL,
  `chunk_index` int(11) NOT NULL DEFAULT 0,
  `content` longtext NOT NULL,
  `metadata_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`metadata_json`)),
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `evidence_findings`
--

CREATE TABLE `evidence_findings` (
  `id` int(11) NOT NULL,
  `evidence_item_id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `submission_id` int(11) DEFAULT NULL,
  `scope_item_id` varchar(50) DEFAULT NULL,
  `criterion_id` varchar(50) DEFAULT NULL,
  `finding_type` varchar(50) NOT NULL,
  `location` varchar(255) DEFAULT NULL,
  `finding_text` text NOT NULL,
  `metadata_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`metadata_json`)),
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `evidence_items`
--

CREATE TABLE `evidence_items` (
  `id` int(11) NOT NULL,
  `evidence_id` varchar(100) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `milestone_id` int(11) DEFAULT NULL,
  `submission_id` int(11) DEFAULT NULL,
  `scope_item_id` varchar(50) DEFAULT NULL,
  `criterion_id` varchar(50) DEFAULT NULL,
  `evidence_type` varchar(50) NOT NULL,
  `original_url` text DEFAULT NULL,
  `storage_path` varchar(255) DEFAULT NULL,
  `file_name` varchar(255) DEFAULT NULL,
  `mime_type` varchar(100) DEFAULT NULL,
  `file_size` bigint(20) DEFAULT 0,
  `sha256_hash` varchar(64) DEFAULT NULL,
  `processing_status` enum('pending','processing','processed','failed','unsupported','blocked','access_required') NOT NULL DEFAULT 'pending',
  `processor_used` varchar(50) DEFAULT NULL,
  `processing_error` text DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `processed_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `evidence_processing_results`
--

CREATE TABLE `evidence_processing_results` (
  `id` int(11) NOT NULL,
  `evidence_item_id` int(11) NOT NULL,
  `processor_name` varchar(50) NOT NULL,
  `processor_version` varchar(20) DEFAULT '1.0.0',
  `status` varchar(50) NOT NULL,
  `result_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`result_json`)),
  `error_message` text DEFAULT NULL,
  `started_at` timestamp NULL DEFAULT current_timestamp(),
  `completed_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `fee_policies`
--

CREATE TABLE `fee_policies` (
  `id` int(11) NOT NULL,
  `scope_type` enum('global','country','currency','segment','organisation','transaction') NOT NULL DEFAULT 'global',
  `scope_value` varchar(120) DEFAULT NULL,
  `version` int(11) NOT NULL DEFAULT 1,
  `fee_type` enum('percentage','fixed','tiered') NOT NULL DEFAULT 'percentage',
  `percentage_bps` int(11) NOT NULL DEFAULT 350,
  `fixed_minor` bigint(20) NOT NULL DEFAULT 0,
  `min_minor` bigint(20) NOT NULL DEFAULT 0,
  `max_minor` bigint(20) DEFAULT NULL,
  `payer_mode` enum('client','provider','split') NOT NULL DEFAULT 'client',
  `client_share_bps` int(11) NOT NULL DEFAULT 10000,
  `provider_share_bps` int(11) NOT NULL DEFAULT 0,
  `effective_from` timestamp NULL DEFAULT current_timestamp(),
  `effective_to` timestamp NULL DEFAULT NULL,
  `status` enum('draft','active','retired') NOT NULL DEFAULT 'active',
  `created_by` int(11) DEFAULT NULL,
  `approved_by` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `fee_policies`
--

INSERT INTO `fee_policies` (`id`, `scope_type`, `scope_value`, `version`, `fee_type`, `percentage_bps`, `fixed_minor`, `min_minor`, `max_minor`, `payer_mode`, `client_share_bps`, `provider_share_bps`, `effective_from`, `effective_to`, `status`, `created_by`, `approved_by`, `created_at`) VALUES
(1, 'global', NULL, 1, 'percentage', 350, 0, 0, NULL, 'client', 10000, 0, '2026-12-22 12:58:53', NULL, 'active', NULL, NULL, '2026-12-22 12:58:53');

-- --------------------------------------------------------

--
-- Table structure for table `funding_tranches`
--

CREATE TABLE `funding_tranches` (
  `id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `tranche_number` int(11) NOT NULL,
  `label` varchar(120) NOT NULL,
  `amount_minor` bigint(20) NOT NULL,
  `currency` varchar(3) NOT NULL DEFAULT 'USD',
  `status` enum('scheduled','funding_required','safeguarded','overdue') NOT NULL DEFAULT 'scheduled',
  `due_date` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `kyc_submissions`
--

CREATE TABLE `kyc_submissions` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `phone` varchar(50) DEFAULT NULL,
  `id_type` varchar(50) DEFAULT NULL,
  `id_number` varchar(100) DEFAULT NULL,
  `id_file` varchar(255) DEFAULT NULL,
  `selfie_file` varchar(255) DEFAULT NULL,
  `biz_name` varchar(255) DEFAULT NULL,
  `biz_reg` varchar(100) DEFAULT NULL,
  `biz_file` varchar(255) DEFAULT NULL,
  `incorp_file` varchar(255) DEFAULT NULL,
  `status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `rejection_reason` text DEFAULT NULL,
  `reviewed_by` int(11) DEFAULT NULL,
  `reviewed_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `submission_type` enum('govt_id','business') NOT NULL DEFAULT 'govt_id'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `ledger_accounts`
--

CREATE TABLE `ledger_accounts` (
  `id` int(11) NOT NULL,
  `code` varchar(80) NOT NULL,
  `name` varchar(160) NOT NULL,
  `account_type` enum('asset','liability','revenue','expense','suspense') NOT NULL,
  `currency` varchar(3) NOT NULL DEFAULT 'USD',
  `owner_type` varchar(40) NOT NULL DEFAULT 'platform',
  `owner_id` int(11) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `ledger_checkpoints`
--

CREATE TABLE `ledger_checkpoints` (
  `id` int(11) NOT NULL,
  `last_journal_id` bigint(20) NOT NULL,
  `checkpoint_hash` char(64) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `ledger_entries`
--

CREATE TABLE `ledger_entries` (
  `id` bigint(20) NOT NULL,
  `journal_id` bigint(20) NOT NULL,
  `account_id` int(11) NOT NULL,
  `direction` enum('debit','credit') NOT NULL,
  `amount_minor` bigint(20) NOT NULL,
  `currency` varchar(3) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `ledger_journals`
--

CREATE TABLE `ledger_journals` (
  `id` bigint(20) NOT NULL,
  `business_event_id` varchar(120) NOT NULL,
  `idempotency_key` varchar(160) NOT NULL,
  `transaction_id` int(11) DEFAULT NULL,
  `money_state` varchar(40) DEFAULT NULL,
  `currency` varchar(3) NOT NULL,
  `description` varchar(255) NOT NULL,
  `fx_meta_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`fx_meta_json`)),
  `created_by` int(11) DEFAULT NULL,
  `prev_hash` char(64) NOT NULL,
  `entry_hash` char(64) NOT NULL,
  `created_at_iso` varchar(40) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `market_configs`
--

CREATE TABLE `market_configs` (
  `id` int(11) NOT NULL,
  `country_code` varchar(10) NOT NULL,
  `currency` varchar(3) NOT NULL DEFAULT 'USD',
  `data_residency_region` varchar(60) NOT NULL DEFAULT 'eu-west-1',
  `local_tax_rate_bps` int(11) NOT NULL DEFAULT 0,
  `requires_qualified_esign` tinyint(1) NOT NULL DEFAULT 0,
  `adr_provider` varchar(160) DEFAULT NULL,
  `enabled_methods_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`enabled_methods_json`)),
  `status` enum('planned','active','restricted') NOT NULL DEFAULT 'planned',
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `milestones`
--

CREATE TABLE `milestones` (
  `id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `title` varchar(255) NOT NULL,
  `amount` decimal(15,2) NOT NULL,
  `status` enum('pending','paid','due','upcoming','submitted','approved','rejected') NOT NULL DEFAULT 'pending',
  `expected_project_progress` int(11) DEFAULT NULL,
  `deliverables` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`deliverables`)),
  `acceptance_criteria` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`acceptance_criteria`)),
  `deliverable_note` text DEFAULT NULL,
  `description` text DEFAULT NULL,
  `ai_suggested_timeline` varchar(100) DEFAULT NULL,
  `start_date` timestamp NULL DEFAULT NULL,
  `due_date` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `is_funded` tinyint(1) NOT NULL DEFAULT 0,
  `funded_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `milestone_certificates`
--

CREATE TABLE `milestone_certificates` (
  `id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `milestone_id` int(11) NOT NULL,
  `approved_by` int(11) NOT NULL,
  `certificate_hash` char(64) NOT NULL,
  `payload_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`payload_json`)),
  `approved_at_utc` varchar(40) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `milestone_submissions`
--

CREATE TABLE `milestone_submissions` (
  `id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `milestone_id` int(11) NOT NULL,
  `submitted_by` int(11) NOT NULL,
  `version` int(11) NOT NULL DEFAULT 1,
  `deliverable_note` text NOT NULL,
  `attachments` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`attachments`)),
  `category` varchar(50) DEFAULT NULL,
  `submission_data` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`submission_data`)),
  `status` varchar(50) NOT NULL DEFAULT 'submitted',
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `notifications`
--

CREATE TABLE `notifications` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `type` varchar(60) NOT NULL,
  `title` varchar(255) NOT NULL,
  `message` text NOT NULL,
  `channel` enum('in_app','email','sms','push') NOT NULL DEFAULT 'in_app',
  `is_read` tinyint(1) NOT NULL DEFAULT 0,
  `metadata` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`metadata`)),
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `notifications`
--

INSERT INTO `notifications` (`id`, `user_id`, `type`, `title`, `message`, `channel`, `is_read`, `metadata`, `created_at`, `updated_at`) VALUES
(1, 1, 'otp_sent', 'Your OTP Code', 'Your verification code is 592055. It expires in 10 minutes.', 'in_app', 0, NULL, '2026-12-22 13:06:53', '2026-12-22 13:06:53'),
(2, 1, 'otp_sent', 'Your OTP Code', 'Your verification code is 467273. It expires in 10 minutes.', 'in_app', 0, NULL, '2026-12-22 13:09:00', '2026-12-22 13:09:00'),
(3, 1, 'otp_sent', 'Your OTP Code', 'Your verification code is 727752. It expires in 10 minutes.', 'in_app', 0, NULL, '2026-12-22 13:11:24', '2026-12-22 13:11:24'),
(4, 1, 'otp_sent', 'Your OTP Code', 'Your verification code is 353392. It expires in 10 minutes.', 'in_app', 0, NULL, '2026-12-22 13:17:07', '2026-12-22 13:17:07'),
(5, 1, 'welcome', 'Welcome to Lumbrr', 'Welcome, Jamiu Sherif! Your account has been created successfully.', 'in_app', 0, NULL, '2026-12-22 13:17:24', '2026-12-22 13:17:24'),
(6, 1, 'security_alert', 'Security Alert', 'A new login was detected on your account from Windows PC.', 'in_app', 0, NULL, '2026-12-22 13:17:24', '2026-12-22 13:17:24'),
(7, 2, 'otp_sent', 'Your OTP Code', 'Your verification code is 156751. It expires in 10 minutes.', 'in_app', 0, NULL, '2026-12-22 13:19:46', '2026-12-22 13:19:46'),
(8, 2, 'welcome', 'Welcome to Lumbrr', 'Welcome, Jamiu Abiola! Your account has been created successfully.', 'in_app', 0, NULL, '2026-12-22 13:21:00', '2026-12-22 13:21:00'),
(9, 2, 'security_alert', 'Security Alert', 'A new login was detected on your account from Windows PC.', 'in_app', 0, NULL, '2026-12-22 13:21:00', '2026-12-22 13:21:00'),
(10, 1, 'wallet_funded', 'Wallet Funded', 'Your wallet has been credited with $360.48. New balance: $360.48.', 'in_app', 0, NULL, '2026-12-22 13:22:24', '2026-12-22 13:22:24'),
(11, 3, 'otp_sent', 'Your OTP Code', 'Your verification code is 188140. It expires in 10 minutes.', 'in_app', 0, NULL, '2026-12-22 13:24:37', '2026-12-22 13:24:37'),
(12, 3, 'welcome', 'Welcome to Lumbrr', 'Welcome, Jamiu Sherifdeen! Your account has been created successfully.', 'in_app', 0, NULL, '2026-12-22 13:24:54', '2026-12-22 13:24:54'),
(13, 3, 'security_alert', 'Security Alert', 'A new login was detected on your account from Windows PC.', 'in_app', 0, NULL, '2026-12-22 13:24:54', '2026-12-22 13:24:54'),
(14, 1, 'security_alert', 'Security Alert', 'A new login was detected on your account from Windows PC.', 'in_app', 0, NULL, '2026-12-24 07:22:52', '2026-12-24 07:22:52');

-- --------------------------------------------------------

--
-- Table structure for table `organisations`
--

CREATE TABLE `organisations` (
  `id` int(11) NOT NULL,
  `name` varchar(255) NOT NULL,
  `org_type` enum('client_org','agency') NOT NULL DEFAULT 'client_org',
  `country` varchar(10) NOT NULL DEFAULT 'NG',
  `registration_number` varchar(120) DEFAULT NULL,
  `created_by` int(11) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `organisation_members`
--

CREATE TABLE `organisation_members` (
  `id` int(11) NOT NULL,
  `organisation_id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `role` enum('owner','admin','approver','member','finance','auditor') NOT NULL DEFAULT 'member',
  `spend_limit_minor` bigint(20) DEFAULT NULL,
  `status` enum('active','invited','suspended') NOT NULL DEFAULT 'active',
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `org_departments`
--

CREATE TABLE `org_departments` (
  `id` int(11) NOT NULL,
  `organisation_id` int(11) NOT NULL,
  `name` varchar(160) NOT NULL,
  `cost_centre_code` varchar(60) NOT NULL,
  `monthly_limit_minor` bigint(20) DEFAULT NULL,
  `currency` varchar(3) NOT NULL DEFAULT 'USD',
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `org_purchase_orders`
--

CREATE TABLE `org_purchase_orders` (
  `id` int(11) NOT NULL,
  `organisation_id` int(11) NOT NULL,
  `department_id` int(11) DEFAULT NULL,
  `transaction_id` int(11) DEFAULT NULL,
  `po_number` varchar(80) NOT NULL,
  `budget_code` varchar(80) DEFAULT NULL,
  `amount_minor` bigint(20) NOT NULL,
  `currency` varchar(3) NOT NULL DEFAULT 'USD',
  `created_by` int(11) NOT NULL,
  `status` enum('open','closed','cancelled') NOT NULL DEFAULT 'open',
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `org_sso_configs`
--

CREATE TABLE `org_sso_configs` (
  `id` int(11) NOT NULL,
  `organisation_id` int(11) NOT NULL,
  `protocol` enum('saml','oidc') NOT NULL DEFAULT 'oidc',
  `issuer_url` varchar(500) NOT NULL,
  `sso_url` varchar(500) NOT NULL,
  `allowed_domains_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`allowed_domains_json`)),
  `enabled` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `org_vendors`
--

CREATE TABLE `org_vendors` (
  `id` int(11) NOT NULL,
  `organisation_id` int(11) NOT NULL,
  `vendor_user_id` int(11) NOT NULL,
  `status` enum('approved','blocked') NOT NULL DEFAULT 'approved',
  `note` text DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `otp_codes`
--

CREATE TABLE `otp_codes` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `email` varchar(255) DEFAULT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `code` varchar(255) NOT NULL,
  `type` enum('signup','forgot','phone_verification','login_2fa') NOT NULL DEFAULT 'signup',
  `expires_at` timestamp NULL DEFAULT NULL,
  `used` tinyint(1) NOT NULL DEFAULT 0,
  `attempts` int(11) NOT NULL DEFAULT 0,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `otp_codes`
--

INSERT INTO `otp_codes` (`id`, `user_id`, `email`, `phone`, `code`, `type`, `expires_at`, `used`, `attempts`, `created_at`) VALUES
(1, 1, NULL, NULL, '592055', 'signup', '2026-12-22 12:16:51', 1, 0, '2026-12-22 13:06:51'),
(2, 1, NULL, NULL, '467273', 'signup', '2026-12-22 12:18:59', 1, 0, '2026-12-22 13:08:59'),
(3, 1, NULL, NULL, '727752', 'signup', '2026-12-22 12:21:19', 1, 0, '2026-12-22 13:11:19'),
(4, 1, NULL, NULL, '353392', 'signup', '2026-12-22 12:27:05', 1, 0, '2026-12-22 13:17:05'),
(5, 2, NULL, NULL, '156751', 'signup', '2026-12-22 12:29:45', 1, 0, '2026-12-22 13:19:45'),
(6, 3, NULL, NULL, '188140', 'signup', '2026-12-22 12:34:35', 1, 0, '2026-12-22 13:24:35');

-- --------------------------------------------------------

--
-- Table structure for table `partner_webhooks_log`
--

CREATE TABLE `partner_webhooks_log` (
  `id` int(11) NOT NULL,
  `api_key_id` int(11) NOT NULL,
  `event_type` varchar(80) NOT NULL,
  `transaction_id` int(11) DEFAULT NULL,
  `target_url` varchar(500) NOT NULL,
  `payload` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`payload`)),
  `response_status` int(11) DEFAULT NULL,
  `response_body` text DEFAULT NULL,
  `status` enum('success','failed','pending') NOT NULL DEFAULT 'pending',
  `attempts` int(11) NOT NULL DEFAULT 1,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `payments`
--

CREATE TABLE `payments` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `reference` varchar(100) NOT NULL,
  `amount` decimal(15,2) NOT NULL,
  `amount_kobo` bigint(20) NOT NULL,
  `currency` varchar(3) NOT NULL DEFAULT 'NGN',
  `exchange_rate` decimal(15,4) DEFAULT NULL,
  `purpose` varchar(50) NOT NULL DEFAULT 'wallet_funding',
  `provider` varchar(20) NOT NULL DEFAULT 'paystack',
  `status` varchar(20) NOT NULL DEFAULT 'pending',
  `provider_reference` varchar(100) DEFAULT NULL,
  `provider_transaction_id` varchar(100) DEFAULT NULL,
  `wallet_transaction_id` int(11) DEFAULT NULL,
  `metadata` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`metadata`)),
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `payments`
--

INSERT INTO `payments` (`id`, `user_id`, `reference`, `amount`, `amount_kobo`, `currency`, `exchange_rate`, `purpose`, `provider`, `status`, `provider_reference`, `provider_transaction_id`, `wallet_transaction_id`, `metadata`, `created_at`, `updated_at`) VALUES
(1, 1, 'REF-PAY-1797945709448-18427', 360.48, 50000000, 'NGN', 1387.0578, 'wallet_funding', 'paystack', 'success', 'REF-PAY-1797945709448-18427', '6886894882', 1, '{\"user_email\":\"jamiusherif57@gmail.com\",\"ngn_amount\":500000}', '2026-12-22 13:21:49', '2026-12-22 13:22:24');

-- --------------------------------------------------------

--
-- Table structure for table `provider_profiles`
--

CREATE TABLE `provider_profiles` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `headline` varchar(255) NOT NULL DEFAULT '',
  `category` varchar(80) NOT NULL DEFAULT 'software',
  `skills_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`skills_json`)),
  `certifications_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`certifications_json`)),
  `portfolio_links_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`portfolio_links_json`)),
  `availability` enum('available','limited','unavailable') NOT NULL DEFAULT 'available',
  `typical_rate_minor` bigint(20) DEFAULT NULL,
  `currency` varchar(3) NOT NULL DEFAULT 'USD',
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `provider_shortlists`
--

CREATE TABLE `provider_shortlists` (
  `id` int(11) NOT NULL,
  `client_id` int(11) NOT NULL,
  `provider_id` int(11) NOT NULL,
  `note` text DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `push_subscriptions`
--

CREATE TABLE `push_subscriptions` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `endpoint` text NOT NULL,
  `p256dh` varchar(255) NOT NULL,
  `auth` varchar(255) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `reconciliation_cases`
--

CREATE TABLE `reconciliation_cases` (
  `id` int(11) NOT NULL,
  `level` enum('level_1_ledger_partner','level_2_partner_bank','level_3_safeguarding') NOT NULL,
  `currency` varchar(3) NOT NULL DEFAULT 'USD',
  `ledger_amount_minor` bigint(20) NOT NULL,
  `partner_amount_minor` bigint(20) NOT NULL,
  `difference_minor` bigint(20) NOT NULL,
  `severity` enum('warning','p1_critical') NOT NULL DEFAULT 'warning',
  `reason_code` varchar(80) DEFAULT NULL,
  `owner_id` int(11) DEFAULT NULL,
  `status` enum('open','investigating','resolved') NOT NULL DEFAULT 'open',
  `resolved_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `refresh_tokens`
--

CREATE TABLE `refresh_tokens` (
  `id` bigint(20) NOT NULL,
  `user_id` int(11) NOT NULL,
  `token_hash` char(64) NOT NULL,
  `family_id` varchar(64) NOT NULL,
  `revoked` tinyint(1) DEFAULT 0,
  `replaced_by_hash` char(64) DEFAULT NULL,
  `expires_at` datetime NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `refresh_tokens`
--

INSERT INTO `refresh_tokens` (`id`, `user_id`, `token_hash`, `family_id`, `revoked`, `replaced_by_hash`, `expires_at`, `created_at`) VALUES
(1, 1, '5ce38d58d18d91dea9cb1d3dad810ff86cda359c9dc1944ebd61026a06936f87', 'ac9e74d4-c7a8-468f-a493-8f0acbec813d', 0, NULL, '2027-01-23 07:22:52', '2026-12-24 07:22:52');

-- --------------------------------------------------------

--
-- Table structure for table `refund_requests`
--

CREATE TABLE `refund_requests` (
  `id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `milestone_id` int(11) DEFAULT NULL,
  `recipient_client_id` int(11) NOT NULL,
  `refund_type` enum('full','partial') NOT NULL DEFAULT 'full',
  `principal_minor` bigint(20) NOT NULL,
  `fee_refund_minor` bigint(20) NOT NULL DEFAULT 0,
  `total_refund_minor` bigint(20) NOT NULL,
  `currency` varchar(3) NOT NULL DEFAULT 'USD',
  `original_payment_ref` varchar(160) DEFAULT NULL,
  `reason_code` varchar(80) NOT NULL,
  `reason_note` text DEFAULT NULL,
  `requested_by` int(11) NOT NULL,
  `approved_by` int(11) DEFAULT NULL,
  `settlement_id` bigint(20) DEFAULT NULL,
  `status` enum('pending_approval','approved','executed','rejected') NOT NULL DEFAULT 'pending_approval',
  `executed_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `retainer_schedules`
--

CREATE TABLE `retainer_schedules` (
  `id` int(11) NOT NULL,
  `transaction_id` int(11) DEFAULT NULL,
  `client_id` int(11) NOT NULL,
  `provider_id` int(11) NOT NULL,
  `title` varchar(255) NOT NULL,
  `amount_minor` bigint(20) NOT NULL,
  `currency` varchar(3) NOT NULL DEFAULT 'USD',
  `cadence` enum('weekly','biweekly','monthly','quarterly') NOT NULL DEFAULT 'monthly',
  `max_cycles` int(11) DEFAULT NULL,
  `completed_cycles` int(11) NOT NULL DEFAULT 0,
  `next_billing_at` timestamp NOT NULL,
  `status` enum('active','paused','cancelled','completed') NOT NULL DEFAULT 'active',
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `reviews`
--

CREATE TABLE `reviews` (
  `id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `reviewer_id` int(11) NOT NULL,
  `reviewee_id` int(11) NOT NULL,
  `rating` int(11) NOT NULL,
  `comment` text DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `revision_requests`
--

CREATE TABLE `revision_requests` (
  `id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `milestone_id` int(11) NOT NULL,
  `submission_id` int(11) DEFAULT NULL,
  `requested_by` int(11) NOT NULL,
  `reason` varchar(255) DEFAULT NULL,
  `details` text NOT NULL,
  `status` varchar(50) NOT NULL DEFAULT 'open',
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `settlement_instructions`
--

CREATE TABLE `settlement_instructions` (
  `id` bigint(20) NOT NULL,
  `idempotency_key` varchar(160) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `milestone_id` int(11) DEFAULT NULL,
  `instruction_type` enum('payout','refund') NOT NULL DEFAULT 'payout',
  `recipient_user_id` int(11) NOT NULL,
  `gross_amount_minor` bigint(20) NOT NULL,
  `fee_amount_minor` bigint(20) NOT NULL DEFAULT 0,
  `net_amount_minor` bigint(20) NOT NULL,
  `currency` varchar(3) NOT NULL DEFAULT 'USD',
  `hold_until` timestamp NULL DEFAULT NULL,
  `requires_dual_approval` tinyint(1) NOT NULL DEFAULT 0,
  `retry_count` int(11) NOT NULL DEFAULT 0,
  `partner_reference` varchar(160) DEFAULT NULL,
  `status` enum('awaiting_approval','payout_pending','payout_sent','payout_confirmed','payout_failed','cancelled') NOT NULL DEFAULT 'payout_pending',
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `subscriptions`
--

CREATE TABLE `subscriptions` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `plan_id` varchar(50) NOT NULL DEFAULT 'silver',
  `billing_cycle` enum('monthly','annual') NOT NULL DEFAULT 'monthly',
  `status` enum('pending','active','past_due','cancelled','expired','suspended') NOT NULL DEFAULT 'active',
  `starts_at` timestamp NULL DEFAULT current_timestamp(),
  `ends_at` timestamp NULL DEFAULT NULL,
  `payment_provider` varchar(50) DEFAULT NULL,
  `provider_customer_id` varchar(255) DEFAULT NULL,
  `provider_subscription_id` varchar(255) DEFAULT NULL,
  `provider_reference_id` varchar(255) DEFAULT NULL,
  `auto_renew` tinyint(1) NOT NULL DEFAULT 1,
  `cancelled_at` timestamp NULL DEFAULT NULL,
  `metadata` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`metadata`)),
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `pending_plan_id` varchar(50) DEFAULT NULL,
  `pending_billing_cycle` varchar(50) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `subscriptions_history`
--

CREATE TABLE `subscriptions_history` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `plan_id` varchar(50) NOT NULL,
  `billing_cycle` enum('monthly','annual') NOT NULL DEFAULT 'monthly',
  `status` varchar(50) NOT NULL,
  `starts_at` timestamp NULL DEFAULT NULL,
  `ends_at` timestamp NULL DEFAULT NULL,
  `payment_provider` varchar(50) DEFAULT NULL,
  `provider_reference_id` varchar(255) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `suspension_appeals`
--

CREATE TABLE `suspension_appeals` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `reason_code` varchar(80) NOT NULL,
  `explanation` text NOT NULL,
  `evidence_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`evidence_json`)),
  `sla_due_at` timestamp NOT NULL,
  `reviewed_by` int(11) DEFAULT NULL,
  `decision_note` text DEFAULT NULL,
  `status` enum('open','approved','rejected') NOT NULL DEFAULT 'open',
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `timesheets`
--

CREATE TABLE `timesheets` (
  `id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `provider_id` int(11) NOT NULL,
  `week_start_date` date NOT NULL,
  `hours_logged` decimal(6,2) NOT NULL,
  `hourly_rate_minor` bigint(20) NOT NULL,
  `weekly_cap_hours` decimal(6,2) DEFAULT NULL,
  `amount_minor` bigint(20) NOT NULL,
  `currency` varchar(3) NOT NULL DEFAULT 'USD',
  `notes` text DEFAULT NULL,
  `reviewed_by` int(11) DEFAULT NULL,
  `review_note` text DEFAULT NULL,
  `reviewed_at` timestamp NULL DEFAULT NULL,
  `status` enum('draft','submitted','approved','rejected') NOT NULL DEFAULT 'submitted',
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `transactions`
--

CREATE TABLE `transactions` (
  `id` int(11) NOT NULL,
  `txn_code` varchar(50) NOT NULL,
  `title` varchar(255) NOT NULL,
  `category` varchar(100) NOT NULL,
  `amount` decimal(15,2) NOT NULL,
  `currency` varchar(3) NOT NULL DEFAULT 'USD',
  `buyer_id` int(11) NOT NULL,
  `seller_id` int(11) NOT NULL,
  `escrow_fee_rate` decimal(5,4) NOT NULL DEFAULT 0.0350,
  `escrow_fee_amount` decimal(15,2) NOT NULL DEFAULT 0.00,
  `escrow_balance` decimal(15,2) NOT NULL DEFAULT 0.00,
  `released_amount` decimal(15,2) NOT NULL DEFAULT 0.00,
  `status` enum('pending','funded','inprogress','inspection','audit','approved','revision','completed','disputed') NOT NULL DEFAULT 'pending',
  `review_days` int(11) NOT NULL DEFAULT 3,
  `milestones_count` int(11) NOT NULL DEFAULT 1,
  `scope_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`scope_json`)),
  `ai_estimated_timeline` varchar(100) DEFAULT NULL,
  `agreed_duration` varchar(100) DEFAULT NULL,
  `agreed_deadline` timestamp NULL DEFAULT NULL,
  `deadline_notified_at` timestamp NULL DEFAULT NULL,
  `revision_policy` varchar(255) DEFAULT '2 rounds of minor revisions',
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `transaction_events`
--

CREATE TABLE `transaction_events` (
  `id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `action` varchar(100) NOT NULL,
  `from_status` varchar(50) DEFAULT NULL,
  `to_status` varchar(50) DEFAULT NULL,
  `note` text DEFAULT NULL,
  `metadata` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`metadata`)),
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `transaction_invitations`
--

CREATE TABLE `transaction_invitations` (
  `id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `invited_email` varchar(255) NOT NULL,
  `token_hash` char(64) NOT NULL,
  `invited_by` int(11) NOT NULL,
  `accepted_by` int(11) DEFAULT NULL,
  `status` enum('pending','accepted','expired','revoked') NOT NULL DEFAULT 'pending',
  `expires_at` timestamp NOT NULL,
  `accepted_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `transaction_meeting_notes`
--

CREATE TABLE `transaction_meeting_notes` (
  `id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `meeting_url` varchar(500) DEFAULT NULL,
  `notes` text NOT NULL,
  `recording_consent_confirmed` tinyint(1) NOT NULL DEFAULT 0,
  `created_by` int(11) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `transaction_messages`
--

CREATE TABLE `transaction_messages` (
  `id` bigint(20) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `milestone_id` int(11) DEFAULT NULL,
  `sender_id` int(11) NOT NULL,
  `parent_message_id` bigint(20) DEFAULT NULL,
  `body` text NOT NULL,
  `content_hash` char(64) NOT NULL,
  `off_platform_warning` varchar(255) DEFAULT NULL,
  `soft_deleted_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `transaction_scope_items`
--

CREATE TABLE `transaction_scope_items` (
  `id` int(11) NOT NULL,
  `transaction_id` int(11) NOT NULL,
  `scope_item_id` varchar(50) NOT NULL,
  `name` varchar(255) NOT NULL,
  `description` text DEFAULT NULL,
  `required` tinyint(1) NOT NULL DEFAULT 1,
  `critical` tinyint(1) NOT NULL DEFAULT 0,
  `locked_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `users`
--

CREATE TABLE `users` (
  `id` int(11) NOT NULL,
  `name` varchar(255) NOT NULL,
  `email` varchar(255) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `role` enum('client','provider','admin') NOT NULL DEFAULT 'client',
  `phone` varchar(20) DEFAULT NULL,
  `phone_verified` tinyint(1) NOT NULL DEFAULT 0,
  `phone_verified_at` timestamp NULL DEFAULT NULL,
  `kyc_tier` int(11) NOT NULL DEFAULT 1,
  `is_verified` tinyint(1) NOT NULL DEFAULT 0,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `email_verified_at` timestamp NULL DEFAULT NULL,
  `two_factor_enabled` tinyint(1) NOT NULL DEFAULT 0,
  `notif_email` tinyint(1) NOT NULL DEFAULT 1,
  `notif_sms` tinyint(1) NOT NULL DEFAULT 0,
  `notif_push` tinyint(1) NOT NULL DEFAULT 1,
  `public_profile` tinyint(1) NOT NULL DEFAULT 1,
  `marketing_comms` tinyint(1) NOT NULL DEFAULT 0,
  `deleted_at` timestamp NULL DEFAULT NULL,
  `portfolio_url` varchar(255) DEFAULT NULL,
  `portfolio_verified` tinyint(1) NOT NULL DEFAULT 0,
  `portfolio_verified_at` timestamp NULL DEFAULT NULL,
  `portfolio_status` enum('none','pending','approved','rejected') NOT NULL DEFAULT 'none',
  `portfolio_rejection_reason` text DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `users`
--

INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `role`, `phone`, `phone_verified`, `phone_verified_at`, `kyc_tier`, `is_verified`, `is_active`, `email_verified_at`, `two_factor_enabled`, `notif_email`, `notif_sms`, `notif_push`, `public_profile`, `marketing_comms`, `deleted_at`, `portfolio_url`, `portfolio_verified`, `portfolio_verified_at`, `portfolio_status`, `portfolio_rejection_reason`, `created_at`, `updated_at`) VALUES
(1, 'Jamiu Sherif', 'jamiusherif57@gmail.com', '$argon2id$v=19$m=19456,t=2,p=1$vRt8kte1YySjWHtknhcjyQ$SBQEwtAHT/UsUhN1lGdgE+V6OwhsytlsVSDl8xy0L4M', 'client', NULL, 0, NULL, 1, 1, 1, NULL, 0, 1, 0, 1, 1, 0, NULL, NULL, 0, NULL, 'none', NULL, '2026-12-22 13:06:51', '2026-12-22 13:17:24'),
(2, 'Jamiu Abiola', 'jamiuabiola57@gmail.com', '$argon2id$v=19$m=19456,t=2,p=1$UANe0hI5vwILmACg41QbXQ$W8lJsn3dsNEHhdDCENcRk68do2w5sY+Yo4WV+afMHUM', 'provider', NULL, 0, NULL, 1, 1, 1, NULL, 0, 1, 0, 1, 1, 0, NULL, NULL, 0, NULL, 'none', NULL, '2026-12-22 13:19:45', '2026-12-22 13:21:00'),
(3, 'Jamiu Sherifdeen', 'jamiusherifdeen578@gmail.com', '$argon2id$v=19$m=19456,t=2,p=1$kOKV6zJWAz5Mvh6jlShtfg$ntFB5fCqA7YpR5+caQAqpdQvxNqO+P/EPevH4mOW7go', 'admin', NULL, 0, NULL, 1, 1, 1, NULL, 0, 1, 0, 1, 1, 0, NULL, NULL, 0, NULL, 'none', NULL, '2026-12-22 13:24:35', '2026-12-22 13:25:25');

-- --------------------------------------------------------

--
-- Table structure for table `user_mfa_secrets`
--

CREATE TABLE `user_mfa_secrets` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `mfa_type` enum('totp','webauthn') NOT NULL DEFAULT 'totp',
  `secret_encrypted` text NOT NULL,
  `verified` tinyint(1) NOT NULL DEFAULT 0,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `user_sessions`
--

CREATE TABLE `user_sessions` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `token_jti` varchar(255) NOT NULL,
  `device` varchar(255) NOT NULL,
  `ip_address` varchar(50) DEFAULT NULL,
  `location` varchar(100) DEFAULT NULL,
  `last_active` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `user_sessions`
--

INSERT INTO `user_sessions` (`id`, `user_id`, `token_jti`, `device`, `ip_address`, `location`, `last_active`, `created_at`) VALUES
(1, 1, '77bb9993-7547-4863-b7e9-20e069d6fe54', 'Windows PC', '::1', 'Local Network', '2026-12-22 13:17:24', '2026-12-22 13:17:24'),
(2, 2, 'de281e61-61b0-45ff-967c-64e832a82a10', 'Windows PC', '::1', 'Local Network', '2026-12-22 13:21:00', '2026-12-22 13:21:00'),
(3, 3, 'f4a01ddc-2c33-45f9-88bd-0bd94a442a3d', 'Windows PC', '::1', 'Local Network', '2026-12-22 13:24:54', '2026-12-22 13:24:54'),
(4, 1, '00d5e19b-7a53-4351-9e5b-dbfa02cb2cbb', 'Windows PC', '::1', 'Local Network', '2026-12-24 07:22:52', '2026-12-24 07:22:52');

-- --------------------------------------------------------

--
-- Table structure for table `wallets`
--

CREATE TABLE `wallets` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `balance` decimal(15,2) NOT NULL DEFAULT 0.00,
  `currency` varchar(3) NOT NULL DEFAULT 'USD',
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `wallets`
--

INSERT INTO `wallets` (`id`, `user_id`, `balance`, `currency`, `created_at`, `updated_at`) VALUES
(1, 1, 360.48, 'USD', '2026-12-22 13:06:51', '2026-12-22 13:22:24'),
(2, 2, 0.00, 'USD', '2026-12-22 13:19:45', '2026-12-22 13:19:45'),
(3, 3, 0.00, 'USD', '2026-12-22 13:24:35', '2026-12-22 13:24:35');

-- --------------------------------------------------------

--
-- Table structure for table `wallet_transactions`
--

CREATE TABLE `wallet_transactions` (
  `id` int(11) NOT NULL,
  `wallet_id` int(11) NOT NULL,
  `type` enum('deposit','withdrawal','escrow_hold','escrow_release','escrow_refund','subscription','escrow_fee','adjustment') NOT NULL,
  `amount` decimal(15,2) NOT NULL,
  `currency` varchar(3) NOT NULL DEFAULT 'USD',
  `description` varchar(255) NOT NULL,
  `reference` varchar(100) NOT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `balance_before` decimal(15,2) DEFAULT NULL,
  `balance_after` decimal(15,2) DEFAULT NULL,
  `metadata` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`metadata`)),
  `status` enum('completed','pending','failed','reversed') NOT NULL DEFAULT 'completed'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `wallet_transactions`
--

INSERT INTO `wallet_transactions` (`id`, `wallet_id`, `type`, `amount`, `currency`, `description`, `reference`, `created_at`, `balance_before`, `balance_after`, `metadata`, `status`) VALUES
(1, 1, 'deposit', 360.48, 'USD', 'Paystack Deposit of ₦500,000 converted to $360.48 (Rate: ₦1,387.058/$)', 'REF-DEP-498679', '2026-12-22 13:22:24', 0.00, 360.48, '{\"payment_id\":1,\"paystack_reference\":\"REF-PAY-1797945709448-18427\",\"amount_kobo\":50000000,\"amount_ngn\":500000,\"exchange_rate\":\"1387.0578\",\"gateway_transaction_id\":\"6886894882\",\"gateway_channel\":\"card\",\"customer_email\":\"jamiusherif57@gmail.com\"}', 'completed');

-- --------------------------------------------------------

--
-- Table structure for table `webhook_dlq`
--

CREATE TABLE `webhook_dlq` (
  `id` bigint(20) NOT NULL,
  `inbox_id` bigint(20) DEFAULT NULL,
  `provider` varchar(40) NOT NULL,
  `event_id` varchar(160) NOT NULL,
  `event_type` varchar(120) NOT NULL,
  `raw_payload` longtext NOT NULL,
  `error_message` text NOT NULL,
  `status` enum('open','replayed','dismissed') NOT NULL DEFAULT 'open',
  `replayed_by` int(11) DEFAULT NULL,
  `replayed_at` timestamp NULL DEFAULT NULL,
  `replay_note` text DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `webhook_events`
--

CREATE TABLE `webhook_events` (
  `id` int(11) NOT NULL,
  `provider` varchar(20) NOT NULL DEFAULT 'paystack',
  `event_type` varchar(100) NOT NULL,
  `provider_reference` varchar(100) NOT NULL,
  `idempotency_key` varchar(255) NOT NULL,
  `payload` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`payload`)),
  `processed_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `webhook_inbox`
--

CREATE TABLE `webhook_inbox` (
  `id` bigint(20) NOT NULL,
  `provider` varchar(40) NOT NULL,
  `event_id` varchar(160) NOT NULL,
  `event_type` varchar(120) NOT NULL,
  `raw_payload` longtext NOT NULL,
  `signature_verified` tinyint(1) NOT NULL DEFAULT 0,
  `status` enum('received','processed','dead_letter') NOT NULL DEFAULT 'received',
  `received_at` timestamp NULL DEFAULT current_timestamp(),
  `processed_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `withdrawals`
--

CREATE TABLE `withdrawals` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `bank_account_id` int(11) NOT NULL,
  `reference` varchar(100) NOT NULL,
  `amount` decimal(15,2) NOT NULL,
  `amount_kobo` bigint(20) NOT NULL,
  `currency` varchar(3) NOT NULL DEFAULT 'NGN',
  `exchange_rate` decimal(15,4) DEFAULT NULL,
  `provider` varchar(20) NOT NULL DEFAULT 'paystack',
  `status` varchar(30) NOT NULL DEFAULT 'pending',
  `provider_transfer_code` varchar(100) DEFAULT NULL,
  `provider_recipient_code` varchar(100) DEFAULT NULL,
  `wallet_transaction_id` int(11) DEFAULT NULL,
  `failure_reason` text DEFAULT NULL,
  `requested_at` timestamp NULL DEFAULT current_timestamp(),
  `processed_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Indexes for dumped tables
--

--
-- Indexes for table `acceptance_criteria`
--
ALTER TABLE `acceptance_criteria`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_tx_criterion` (`transaction_id`,`criterion_id`),
  ADD KEY `idx_ac_scope_item` (`scope_item_id`),
  ADD KEY `idx_ac_tx` (`transaction_id`);

--
-- Indexes for table `agreement_acceptances`
--
ALTER TABLE `agreement_acceptances`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_agr_acc` (`agreement_version_id`,`user_id`);

--
-- Indexes for table `agreement_esign_envelopes`
--
ALTER TABLE `agreement_esign_envelopes`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_esign_agr` (`agreement_version_id`);

--
-- Indexes for table `agreement_versions`
--
ALTER TABLE `agreement_versions`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_agr_tx` (`transaction_id`,`version_number`);

--
-- Indexes for table `ai_audits`
--
ALTER TABLE `ai_audits`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_ai_audits_tx` (`transaction_id`),
  ADD KEY `idx_ai_audits_m` (`milestone_id`),
  ADD KEY `idx_ai_audits_sub` (`submission_id`),
  ADD KEY `audited_by` (`audited_by`);

--
-- Indexes for table `ai_dispute_analyses`
--
ALTER TABLE `ai_dispute_analyses`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_ada_dispute` (`dispute_id`),
  ADD KEY `idx_ada_tx` (`transaction_id`);

--
-- Indexes for table `ai_gateway_logs`
--
ALTER TABLE `ai_gateway_logs`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_aigw_user` (`user_id`,`created_at`),
  ADD KEY `idx_aigw_feature` (`feature`);

--
-- Indexes for table `ai_usage`
--
ALTER TABLE `ai_usage`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_ai_usage_user_feature` (`user_id`,`feature`,`created_at`);

--
-- Indexes for table `analyzer_results`
--
ALTER TABLE `analyzer_results`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_ar_job` (`audit_job_id`);

--
-- Indexes for table `api_keys`
--
ALTER TABLE `api_keys`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `public_key` (`public_key`),
  ADD KEY `idx_api_keys_public` (`public_key`),
  ADD KEY `idx_api_keys_user` (`user_id`);

--
-- Indexes for table `approval_requests`
--
ALTER TABLE `approval_requests`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_appr_status` (`status`),
  ADD KEY `idx_appr_requester` (`requested_by`);

--
-- Indexes for table `audit_jobs`
--
ALTER TABLE `audit_jobs`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `job_id` (`job_id`),
  ADD UNIQUE KEY `idempotency_key` (`idempotency_key`),
  ADD KEY `idx_aj_status` (`status`,`next_retry_at`),
  ADD KEY `idx_aj_tx` (`transaction_id`);

--
-- Indexes for table `audit_logs`
--
ALTER TABLE `audit_logs`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_audit_resource` (`resource_type`,`resource_id`),
  ADD KEY `idx_audit_actor` (`actor_id`),
  ADD KEY `idx_audit_action` (`action`);

--
-- Indexes for table `audit_snapshots`
--
ALTER TABLE `audit_snapshots`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `snapshot_id` (`snapshot_id`),
  ADD KEY `idx_as_tx` (`transaction_id`),
  ADD KEY `idx_as_sub` (`submission_id`);

--
-- Indexes for table `bank_accounts`
--
ALTER TABLE `bank_accounts`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_user_bank_acct` (`user_id`,`bank_code`,`account_number`),
  ADD KEY `idx_bank_accounts_user` (`user_id`);

--
-- Indexes for table `chargeback_cases`
--
ALTER TABLE `chargeback_cases`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_cb_tx` (`transaction_id`);

--
-- Indexes for table `communication_access_logs`
--
ALTER TABLE `communication_access_logs`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_cal_tx` (`transaction_id`),
  ADD KEY `idx_cal_staff` (`staff_user_id`);

--
-- Indexes for table `compliance_cases`
--
ALTER TABLE `compliance_cases`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_cc_status` (`status`),
  ADD KEY `idx_cc_tx` (`transaction_id`);

--
-- Indexes for table `contact_messages`
--
ALTER TABLE `contact_messages`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_contact_status_created` (`status`,`created_at`),
  ADD KEY `idx_contact_email` (`email`);

--
-- Indexes for table `disputes`
--
ALTER TABLE `disputes`
  ADD PRIMARY KEY (`id`),
  ADD KEY `transaction_id` (`transaction_id`),
  ADD KEY `filed_by` (`filed_by`);

--
-- Indexes for table `dispute_appeals`
--
ALTER TABLE `dispute_appeals`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_dispute_party_appeal` (`dispute_id`,`appellant_id`);

--
-- Indexes for table `dispute_evidence_items`
--
ALTER TABLE `dispute_evidence_items`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_dei_dispute` (`dispute_id`);

--
-- Indexes for table `evidence_chunks`
--
ALTER TABLE `evidence_chunks`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `chunk_id` (`chunk_id`),
  ADD KEY `idx_ec_item` (`evidence_item_id`),
  ADD KEY `idx_ec_tx` (`transaction_id`);

--
-- Indexes for table `evidence_findings`
--
ALTER TABLE `evidence_findings`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_ef_item` (`evidence_item_id`),
  ADD KEY `idx_ef_tx_scope` (`transaction_id`,`scope_item_id`);

--
-- Indexes for table `evidence_items`
--
ALTER TABLE `evidence_items`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `evidence_id` (`evidence_id`),
  ADD KEY `idx_ei_tx` (`transaction_id`),
  ADD KEY `idx_ei_sub` (`submission_id`),
  ADD KEY `idx_ei_scope` (`transaction_id`,`scope_item_id`);

--
-- Indexes for table `evidence_processing_results`
--
ALTER TABLE `evidence_processing_results`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_epr_item` (`evidence_item_id`);

--
-- Indexes for table `fee_policies`
--
ALTER TABLE `fee_policies`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_fp_scope` (`scope_type`,`scope_value`,`status`);

--
-- Indexes for table `funding_tranches`
--
ALTER TABLE `funding_tranches`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_ft_tx` (`transaction_id`);

--
-- Indexes for table `kyc_submissions`
--
ALTER TABLE `kyc_submissions`
  ADD PRIMARY KEY (`id`),
  ADD KEY `user_id` (`user_id`),
  ADD KEY `reviewed_by` (`reviewed_by`);

--
-- Indexes for table `ledger_accounts`
--
ALTER TABLE `ledger_accounts`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_ledger_acc` (`code`,`currency`);

--
-- Indexes for table `ledger_checkpoints`
--
ALTER TABLE `ledger_checkpoints`
  ADD PRIMARY KEY (`id`);

--
-- Indexes for table `ledger_entries`
--
ALTER TABLE `ledger_entries`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_le_journal` (`journal_id`),
  ADD KEY `idx_le_account` (`account_id`);

--
-- Indexes for table `ledger_journals`
--
ALTER TABLE `ledger_journals`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `idempotency_key` (`idempotency_key`),
  ADD KEY `idx_lj_tx` (`transaction_id`),
  ADD KEY `idx_lj_event` (`business_event_id`);

--
-- Indexes for table `market_configs`
--
ALTER TABLE `market_configs`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `country_code` (`country_code`);

--
-- Indexes for table `milestones`
--
ALTER TABLE `milestones`
  ADD PRIMARY KEY (`id`),
  ADD KEY `transaction_id` (`transaction_id`);

--
-- Indexes for table `milestone_certificates`
--
ALTER TABLE `milestone_certificates`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `milestone_id` (`milestone_id`);

--
-- Indexes for table `milestone_submissions`
--
ALTER TABLE `milestone_submissions`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_m_sub_tx_m` (`transaction_id`,`milestone_id`),
  ADD KEY `milestone_id` (`milestone_id`),
  ADD KEY `submitted_by` (`submitted_by`);

--
-- Indexes for table `notifications`
--
ALTER TABLE `notifications`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_notifications_user_read` (`user_id`,`is_read`),
  ADD KEY `idx_notifications_type` (`type`);

--
-- Indexes for table `organisations`
--
ALTER TABLE `organisations`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_org_creator` (`created_by`);

--
-- Indexes for table `organisation_members`
--
ALTER TABLE `organisation_members`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_org_user` (`organisation_id`,`user_id`),
  ADD KEY `user_id` (`user_id`);

--
-- Indexes for table `org_departments`
--
ALTER TABLE `org_departments`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_dept_org` (`organisation_id`);

--
-- Indexes for table `org_purchase_orders`
--
ALTER TABLE `org_purchase_orders`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_po_org` (`organisation_id`);

--
-- Indexes for table `org_sso_configs`
--
ALTER TABLE `org_sso_configs`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `organisation_id` (`organisation_id`);

--
-- Indexes for table `org_vendors`
--
ALTER TABLE `org_vendors`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_org_vendor` (`organisation_id`,`vendor_user_id`);

--
-- Indexes for table `otp_codes`
--
ALTER TABLE `otp_codes`
  ADD PRIMARY KEY (`id`),
  ADD KEY `user_id` (`user_id`);

--
-- Indexes for table `partner_webhooks_log`
--
ALTER TABLE `partner_webhooks_log`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_pw_key` (`api_key_id`),
  ADD KEY `idx_pw_status` (`status`);

--
-- Indexes for table `payments`
--
ALTER TABLE `payments`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `reference` (`reference`),
  ADD KEY `idx_payments_user` (`user_id`),
  ADD KEY `idx_payments_status` (`status`);

--
-- Indexes for table `provider_profiles`
--
ALTER TABLE `provider_profiles`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `user_id` (`user_id`),
  ADD KEY `idx_pp_cat_avail` (`category`,`availability`);

--
-- Indexes for table `provider_shortlists`
--
ALTER TABLE `provider_shortlists`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_shortlist` (`client_id`,`provider_id`);

--
-- Indexes for table `push_subscriptions`
--
ALTER TABLE `push_subscriptions`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_push_subs_user` (`user_id`);

--
-- Indexes for table `reconciliation_cases`
--
ALTER TABLE `reconciliation_cases`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_recon_status` (`status`);

--
-- Indexes for table `refresh_tokens`
--
ALTER TABLE `refresh_tokens`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `token_hash` (`token_hash`),
  ADD KEY `idx_rt_user` (`user_id`),
  ADD KEY `idx_rt_family` (`family_id`);

--
-- Indexes for table `refund_requests`
--
ALTER TABLE `refund_requests`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_ref_status` (`status`),
  ADD KEY `idx_ref_tx` (`transaction_id`);

--
-- Indexes for table `retainer_schedules`
--
ALTER TABLE `retainer_schedules`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_ret_client` (`client_id`),
  ADD KEY `idx_ret_provider` (`provider_id`);

--
-- Indexes for table `reviews`
--
ALTER TABLE `reviews`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `unique_reviewer_transaction` (`transaction_id`,`reviewer_id`),
  ADD KEY `reviewer_id` (`reviewer_id`),
  ADD KEY `reviewee_id` (`reviewee_id`);

--
-- Indexes for table `revision_requests`
--
ALTER TABLE `revision_requests`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_rev_req_tx_m` (`transaction_id`,`milestone_id`),
  ADD KEY `milestone_id` (`milestone_id`),
  ADD KEY `requested_by` (`requested_by`);

--
-- Indexes for table `settlement_instructions`
--
ALTER TABLE `settlement_instructions`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `idempotency_key` (`idempotency_key`),
  ADD KEY `idx_settle_tx` (`transaction_id`),
  ADD KEY `idx_settle_status` (`status`);

--
-- Indexes for table `subscriptions`
--
ALTER TABLE `subscriptions`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `user_id` (`user_id`);

--
-- Indexes for table `subscriptions_history`
--
ALTER TABLE `subscriptions_history`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_sub_hist_user` (`user_id`);

--
-- Indexes for table `suspension_appeals`
--
ALTER TABLE `suspension_appeals`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_sa_user` (`user_id`);

--
-- Indexes for table `timesheets`
--
ALTER TABLE `timesheets`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_ts_tx` (`transaction_id`);

--
-- Indexes for table `transactions`
--
ALTER TABLE `transactions`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `txn_code` (`txn_code`),
  ADD KEY `buyer_id` (`buyer_id`),
  ADD KEY `seller_id` (`seller_id`);

--
-- Indexes for table `transaction_events`
--
ALTER TABLE `transaction_events`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_tx_events_tx` (`transaction_id`);

--
-- Indexes for table `transaction_invitations`
--
ALTER TABLE `transaction_invitations`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `token_hash` (`token_hash`),
  ADD KEY `idx_inv_tx` (`transaction_id`);

--
-- Indexes for table `transaction_meeting_notes`
--
ALTER TABLE `transaction_meeting_notes`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_tmn_tx` (`transaction_id`);

--
-- Indexes for table `transaction_messages`
--
ALTER TABLE `transaction_messages`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_tm_tx` (`transaction_id`);

--
-- Indexes for table `transaction_scope_items`
--
ALTER TABLE `transaction_scope_items`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_tx_scope_item` (`transaction_id`,`scope_item_id`),
  ADD KEY `idx_tsi_tx` (`transaction_id`);

--
-- Indexes for table `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `email` (`email`);

--
-- Indexes for table `user_mfa_secrets`
--
ALTER TABLE `user_mfa_secrets`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `user_id` (`user_id`);

--
-- Indexes for table `user_sessions`
--
ALTER TABLE `user_sessions`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `token_jti` (`token_jti`),
  ADD KEY `user_id` (`user_id`);

--
-- Indexes for table `wallets`
--
ALTER TABLE `wallets`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `user_id` (`user_id`);

--
-- Indexes for table `wallet_transactions`
--
ALTER TABLE `wallet_transactions`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `reference` (`reference`),
  ADD KEY `idx_wt_wallet_created` (`wallet_id`,`created_at`);

--
-- Indexes for table `webhook_dlq`
--
ALTER TABLE `webhook_dlq`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_dlq_status` (`status`);

--
-- Indexes for table `webhook_events`
--
ALTER TABLE `webhook_events`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `idempotency_key` (`idempotency_key`),
  ADD KEY `idx_webhook_events_ref` (`provider_reference`);

--
-- Indexes for table `webhook_inbox`
--
ALTER TABLE `webhook_inbox`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_wh_provider_event` (`provider`,`event_id`);

--
-- Indexes for table `withdrawals`
--
ALTER TABLE `withdrawals`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `reference` (`reference`),
  ADD KEY `idx_withdrawals_user` (`user_id`),
  ADD KEY `idx_withdrawals_status` (`status`),
  ADD KEY `bank_account_id` (`bank_account_id`);

--
-- AUTO_INCREMENT for dumped tables
--

--
-- AUTO_INCREMENT for table `acceptance_criteria`
--
ALTER TABLE `acceptance_criteria`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `agreement_acceptances`
--
ALTER TABLE `agreement_acceptances`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `agreement_esign_envelopes`
--
ALTER TABLE `agreement_esign_envelopes`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `agreement_versions`
--
ALTER TABLE `agreement_versions`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `ai_audits`
--
ALTER TABLE `ai_audits`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `ai_dispute_analyses`
--
ALTER TABLE `ai_dispute_analyses`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `ai_gateway_logs`
--
ALTER TABLE `ai_gateway_logs`
  MODIFY `id` bigint(20) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `ai_usage`
--
ALTER TABLE `ai_usage`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `analyzer_results`
--
ALTER TABLE `analyzer_results`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `api_keys`
--
ALTER TABLE `api_keys`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `approval_requests`
--
ALTER TABLE `approval_requests`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `audit_jobs`
--
ALTER TABLE `audit_jobs`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `audit_logs`
--
ALTER TABLE `audit_logs`
  MODIFY `id` bigint(20) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `audit_snapshots`
--
ALTER TABLE `audit_snapshots`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `bank_accounts`
--
ALTER TABLE `bank_accounts`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `chargeback_cases`
--
ALTER TABLE `chargeback_cases`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `communication_access_logs`
--
ALTER TABLE `communication_access_logs`
  MODIFY `id` bigint(20) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `compliance_cases`
--
ALTER TABLE `compliance_cases`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `contact_messages`
--
ALTER TABLE `contact_messages`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `disputes`
--
ALTER TABLE `disputes`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `dispute_appeals`
--
ALTER TABLE `dispute_appeals`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `dispute_evidence_items`
--
ALTER TABLE `dispute_evidence_items`
  MODIFY `id` bigint(20) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `evidence_chunks`
--
ALTER TABLE `evidence_chunks`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `evidence_findings`
--
ALTER TABLE `evidence_findings`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `evidence_items`
--
ALTER TABLE `evidence_items`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `evidence_processing_results`
--
ALTER TABLE `evidence_processing_results`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `fee_policies`
--
ALTER TABLE `fee_policies`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT for table `funding_tranches`
--
ALTER TABLE `funding_tranches`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `kyc_submissions`
--
ALTER TABLE `kyc_submissions`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `ledger_accounts`
--
ALTER TABLE `ledger_accounts`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `ledger_checkpoints`
--
ALTER TABLE `ledger_checkpoints`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `ledger_entries`
--
ALTER TABLE `ledger_entries`
  MODIFY `id` bigint(20) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `ledger_journals`
--
ALTER TABLE `ledger_journals`
  MODIFY `id` bigint(20) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `market_configs`
--
ALTER TABLE `market_configs`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `milestones`
--
ALTER TABLE `milestones`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `milestone_certificates`
--
ALTER TABLE `milestone_certificates`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `milestone_submissions`
--
ALTER TABLE `milestone_submissions`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `notifications`
--
ALTER TABLE `notifications`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=15;

--
-- AUTO_INCREMENT for table `organisations`
--
ALTER TABLE `organisations`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `organisation_members`
--
ALTER TABLE `organisation_members`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `org_departments`
--
ALTER TABLE `org_departments`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `org_purchase_orders`
--
ALTER TABLE `org_purchase_orders`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `org_sso_configs`
--
ALTER TABLE `org_sso_configs`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `org_vendors`
--
ALTER TABLE `org_vendors`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `otp_codes`
--
ALTER TABLE `otp_codes`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=7;

--
-- AUTO_INCREMENT for table `partner_webhooks_log`
--
ALTER TABLE `partner_webhooks_log`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `payments`
--
ALTER TABLE `payments`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT for table `provider_profiles`
--
ALTER TABLE `provider_profiles`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `provider_shortlists`
--
ALTER TABLE `provider_shortlists`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `push_subscriptions`
--
ALTER TABLE `push_subscriptions`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `reconciliation_cases`
--
ALTER TABLE `reconciliation_cases`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `refresh_tokens`
--
ALTER TABLE `refresh_tokens`
  MODIFY `id` bigint(20) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT for table `refund_requests`
--
ALTER TABLE `refund_requests`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `retainer_schedules`
--
ALTER TABLE `retainer_schedules`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `reviews`
--
ALTER TABLE `reviews`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `revision_requests`
--
ALTER TABLE `revision_requests`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `settlement_instructions`
--
ALTER TABLE `settlement_instructions`
  MODIFY `id` bigint(20) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `subscriptions`
--
ALTER TABLE `subscriptions`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `subscriptions_history`
--
ALTER TABLE `subscriptions_history`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `suspension_appeals`
--
ALTER TABLE `suspension_appeals`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `timesheets`
--
ALTER TABLE `timesheets`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `transactions`
--
ALTER TABLE `transactions`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `transaction_events`
--
ALTER TABLE `transaction_events`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `transaction_invitations`
--
ALTER TABLE `transaction_invitations`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `transaction_meeting_notes`
--
ALTER TABLE `transaction_meeting_notes`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `transaction_messages`
--
ALTER TABLE `transaction_messages`
  MODIFY `id` bigint(20) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `transaction_scope_items`
--
ALTER TABLE `transaction_scope_items`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `users`
--
ALTER TABLE `users`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

--
-- AUTO_INCREMENT for table `user_mfa_secrets`
--
ALTER TABLE `user_mfa_secrets`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `user_sessions`
--
ALTER TABLE `user_sessions`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=5;

--
-- AUTO_INCREMENT for table `wallets`
--
ALTER TABLE `wallets`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

--
-- AUTO_INCREMENT for table `wallet_transactions`
--
ALTER TABLE `wallet_transactions`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT for table `webhook_dlq`
--
ALTER TABLE `webhook_dlq`
  MODIFY `id` bigint(20) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `webhook_events`
--
ALTER TABLE `webhook_events`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `webhook_inbox`
--
ALTER TABLE `webhook_inbox`
  MODIFY `id` bigint(20) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `withdrawals`
--
ALTER TABLE `withdrawals`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- Constraints for dumped tables
--

--
-- Constraints for table `acceptance_criteria`
--
ALTER TABLE `acceptance_criteria`
  ADD CONSTRAINT `acceptance_criteria_ibfk_1` FOREIGN KEY (`scope_item_id`) REFERENCES `transaction_scope_items` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `acceptance_criteria_ibfk_2` FOREIGN KEY (`transaction_id`) REFERENCES `transactions` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `ai_audits`
--
ALTER TABLE `ai_audits`
  ADD CONSTRAINT `ai_audits_ibfk_1` FOREIGN KEY (`transaction_id`) REFERENCES `transactions` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `ai_audits_ibfk_2` FOREIGN KEY (`audited_by`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `ai_dispute_analyses`
--
ALTER TABLE `ai_dispute_analyses`
  ADD CONSTRAINT `ai_dispute_analyses_ibfk_1` FOREIGN KEY (`dispute_id`) REFERENCES `disputes` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `ai_dispute_analyses_ibfk_2` FOREIGN KEY (`transaction_id`) REFERENCES `transactions` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `ai_usage`
--
ALTER TABLE `ai_usage`
  ADD CONSTRAINT `ai_usage_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `analyzer_results`
--
ALTER TABLE `analyzer_results`
  ADD CONSTRAINT `analyzer_results_ibfk_1` FOREIGN KEY (`audit_job_id`) REFERENCES `audit_jobs` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `api_keys`
--
ALTER TABLE `api_keys`
  ADD CONSTRAINT `api_keys_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `audit_jobs`
--
ALTER TABLE `audit_jobs`
  ADD CONSTRAINT `audit_jobs_ibfk_1` FOREIGN KEY (`transaction_id`) REFERENCES `transactions` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `audit_snapshots`
--
ALTER TABLE `audit_snapshots`
  ADD CONSTRAINT `audit_snapshots_ibfk_1` FOREIGN KEY (`transaction_id`) REFERENCES `transactions` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `bank_accounts`
--
ALTER TABLE `bank_accounts`
  ADD CONSTRAINT `bank_accounts_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `disputes`
--
ALTER TABLE `disputes`
  ADD CONSTRAINT `disputes_ibfk_1` FOREIGN KEY (`transaction_id`) REFERENCES `transactions` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `disputes_ibfk_2` FOREIGN KEY (`filed_by`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `evidence_chunks`
--
ALTER TABLE `evidence_chunks`
  ADD CONSTRAINT `evidence_chunks_ibfk_1` FOREIGN KEY (`evidence_item_id`) REFERENCES `evidence_items` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `evidence_chunks_ibfk_2` FOREIGN KEY (`transaction_id`) REFERENCES `transactions` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `evidence_findings`
--
ALTER TABLE `evidence_findings`
  ADD CONSTRAINT `evidence_findings_ibfk_1` FOREIGN KEY (`evidence_item_id`) REFERENCES `evidence_items` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `evidence_findings_ibfk_2` FOREIGN KEY (`transaction_id`) REFERENCES `transactions` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `evidence_items`
--
ALTER TABLE `evidence_items`
  ADD CONSTRAINT `evidence_items_ibfk_1` FOREIGN KEY (`transaction_id`) REFERENCES `transactions` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `evidence_processing_results`
--
ALTER TABLE `evidence_processing_results`
  ADD CONSTRAINT `evidence_processing_results_ibfk_1` FOREIGN KEY (`evidence_item_id`) REFERENCES `evidence_items` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `kyc_submissions`
--
ALTER TABLE `kyc_submissions`
  ADD CONSTRAINT `kyc_submissions_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `kyc_submissions_ibfk_2` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL;

--
-- Constraints for table `ledger_entries`
--
ALTER TABLE `ledger_entries`
  ADD CONSTRAINT `ledger_entries_ibfk_1` FOREIGN KEY (`journal_id`) REFERENCES `ledger_journals` (`id`),
  ADD CONSTRAINT `ledger_entries_ibfk_2` FOREIGN KEY (`account_id`) REFERENCES `ledger_accounts` (`id`);

--
-- Constraints for table `milestones`
--
ALTER TABLE `milestones`
  ADD CONSTRAINT `milestones_ibfk_1` FOREIGN KEY (`transaction_id`) REFERENCES `transactions` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `milestone_submissions`
--
ALTER TABLE `milestone_submissions`
  ADD CONSTRAINT `milestone_submissions_ibfk_1` FOREIGN KEY (`transaction_id`) REFERENCES `transactions` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `milestone_submissions_ibfk_2` FOREIGN KEY (`milestone_id`) REFERENCES `milestones` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `milestone_submissions_ibfk_3` FOREIGN KEY (`submitted_by`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `notifications`
--
ALTER TABLE `notifications`
  ADD CONSTRAINT `notifications_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `organisation_members`
--
ALTER TABLE `organisation_members`
  ADD CONSTRAINT `organisation_members_ibfk_1` FOREIGN KEY (`organisation_id`) REFERENCES `organisations` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `organisation_members_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `otp_codes`
--
ALTER TABLE `otp_codes`
  ADD CONSTRAINT `otp_codes_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `payments`
--
ALTER TABLE `payments`
  ADD CONSTRAINT `payments_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `provider_profiles`
--
ALTER TABLE `provider_profiles`
  ADD CONSTRAINT `provider_profiles_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `push_subscriptions`
--
ALTER TABLE `push_subscriptions`
  ADD CONSTRAINT `push_subscriptions_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `reviews`
--
ALTER TABLE `reviews`
  ADD CONSTRAINT `reviews_ibfk_1` FOREIGN KEY (`transaction_id`) REFERENCES `transactions` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `reviews_ibfk_2` FOREIGN KEY (`reviewer_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `reviews_ibfk_3` FOREIGN KEY (`reviewee_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `revision_requests`
--
ALTER TABLE `revision_requests`
  ADD CONSTRAINT `revision_requests_ibfk_1` FOREIGN KEY (`transaction_id`) REFERENCES `transactions` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `revision_requests_ibfk_2` FOREIGN KEY (`milestone_id`) REFERENCES `milestones` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `revision_requests_ibfk_3` FOREIGN KEY (`requested_by`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `subscriptions`
--
ALTER TABLE `subscriptions`
  ADD CONSTRAINT `subscriptions_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `subscriptions_history`
--
ALTER TABLE `subscriptions_history`
  ADD CONSTRAINT `subscriptions_history_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `transactions`
--
ALTER TABLE `transactions`
  ADD CONSTRAINT `transactions_ibfk_1` FOREIGN KEY (`buyer_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `transactions_ibfk_2` FOREIGN KEY (`seller_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `transaction_events`
--
ALTER TABLE `transaction_events`
  ADD CONSTRAINT `transaction_events_ibfk_1` FOREIGN KEY (`transaction_id`) REFERENCES `transactions` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `transaction_scope_items`
--
ALTER TABLE `transaction_scope_items`
  ADD CONSTRAINT `transaction_scope_items_ibfk_1` FOREIGN KEY (`transaction_id`) REFERENCES `transactions` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `user_mfa_secrets`
--
ALTER TABLE `user_mfa_secrets`
  ADD CONSTRAINT `user_mfa_secrets_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `user_sessions`
--
ALTER TABLE `user_sessions`
  ADD CONSTRAINT `user_sessions_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `wallets`
--
ALTER TABLE `wallets`
  ADD CONSTRAINT `wallets_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `wallet_transactions`
--
ALTER TABLE `wallet_transactions`
  ADD CONSTRAINT `wallet_transactions_ibfk_1` FOREIGN KEY (`wallet_id`) REFERENCES `wallets` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `withdrawals`
--
ALTER TABLE `withdrawals`
  ADD CONSTRAINT `withdrawals_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `withdrawals_ibfk_2` FOREIGN KEY (`bank_account_id`) REFERENCES `bank_accounts` (`id`);
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
