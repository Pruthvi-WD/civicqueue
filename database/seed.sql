-- CivicQueue Seed Data — Davangere City Corporation, Karnataka, India

USE civicqueue_davangere;

INSERT IGNORE INTO departments (id, code, name_en, name_hi, name_kn, description_en) VALUES
(1, 'REV', 'Revenue & Property Tax', 'राजस्व एवं संपत्ति कर', 'ಕಂದಾಯ ಮತ್ತು ಆಸ್ತಿ ತೆರಿಗೆ', 'Property tax assessment, SAS returns, khata extracts, and payment receipts.'),
(2, 'BND', 'Birth & Death Registration', 'जन्म एवं मृत्यु पंजीकरण', 'ಜನನ ಮತ್ತು ಮರಣ ನೋಂದಣಿ', 'Birth and death certificate issuance, corrections, and hospital record verification.'),
(3, 'GRV', 'Public Grievances Cell', 'जन शिकायत निवारण', 'ಸಾರ್ವಜನಿಕ ಕುಂದುಕೊರತೆ ವಿಭಾಗ', 'Citizen grievances, ward escalations, and public service accountability.'),
(4, 'WAT', 'Water Supply & Connections', 'पेयजल आपूर्ति सेवाएँ', 'ನೀರು ಸರಬರಾಜು ಸೇವೆಗಳು', 'New tap connections, meter testing, billing queries, and leakage redressal.'),
(5, 'TRD', 'Trade Licence & Sanitation', 'व्यापार लाइसेंस एवं स्वच्छता', 'ವ್ಯಾಪಾರ ಪರವಾನಗಿ ಮತ್ತು ನೈರ್ಮಲ್ಯ', 'Commercial trade licences, solid waste management, and sanitation clearances.');

INSERT IGNORE INTO services (id, department_id, code, name_en, name_hi, name_kn, description_en, description_hi, description_kn, estimated_duration_min, daily_capacity) VALUES
(1, 1, 'PROP_TAX', 'Property Tax Services', 'संपत्ति कर सेवाएँ', 'ಆಸ್ತಿ ತೆರಿಗೆ ಸೇವೆಗಳು', 'Assessment review, SAS challan verification, and tax clearance certificates.', 'मूल्यांकन समीक्षा, एसएएस चालान सत्यापन और कर चुकता प्रमाणपत्र।', 'ಮೌಲ್ಯಮಾಪನ ಪರಿಶೀಲನೆ, SAS ಚಲನ್ ಪರಿಶೀಲನೆ ಮತ್ತು ತೆರಿಗೆ ಪಾವತಿ ರಸೀದಿ.', 15, 120),
(2, 2, 'BIRTH_DEATH', 'Birth and Death Certificate Services', 'जन्म और मृत्यु प्रमाणपत्र सेवाएँ', 'ಜನನ ಮತ್ತು ಮರಣ ಪ್ರಮಾಣಪತ್ರ ಸೇವೆಗಳು', 'Certified birth/death extracts, name inclusion, and record corrections.', 'प्रमाणित जन्म/मृत्यु उद्धरण, नाम जोड़ना और अभिलेख सुधार।', 'ಪ್ರಮಾಣೀಕೃತ ಜನನ/ಮರಣ ಪ್ರಮಾಣಪತ್ರಗಳು, ಹೆಸರು ಸೇರ್ಪಡೆ ಮತ್ತು ತಿದ್ದುಪಡಿ.', 18, 90),
(3, 3, 'GRIEVANCE', 'Public Grievances', 'जन शिकायतें', 'ಸಾರ್ವಜನಿಕ ಕುಂದುಕೊರತೆಗಳು', 'In-person escalation and ward officer hearing for municipal civic complaints.', 'नगर निगम नागरिक शिकायतों के लिए व्यक्तिगत सुनवाई और वार्ड अधिकारी समीक्षा।', 'ನಾಗರಿಕ ದೂರುಗಳಿಗಾಗಿ ವಾರ್ಡ್ ಅಧಿಕಾರಿಗಳ ಸಮ್ಮುಖದಲ್ಲಿ ಪರಿಶೀಲನೆ.', 12, 80),
(4, 4, 'WATER_SUPPLY', 'Water Supply Services', 'जल आपूर्ति सेवाएँ', 'ನೀರು ಸರಬರಾಜು ಸೇವೆಗಳು', 'Domestic/commercial tap connection applications and meter billing resolution.', 'घरेलू/वाणिज्यिक नल कनेक्शन आवेदन और मीटर बिलिंग समाधान।', 'ಗೃಹ ಮತ್ತು ವಾಣಿಜ್ಯ ನಲ್ಲಿ ಸಂಪರ್ಕ ಅರ್ಜಿಗಳು ಹಾಗೂ ಮೀಟರ್ ಬಿಲ್ ಪರಿಹಾರ.', 15, 90),
(5, 5, 'TRADE_LIC', 'Trade Licence Services', 'व्यापार लाइसेंस सेवाएँ', 'ವ್ಯಾಪಾರ ಪರವಾನಗಿ ಸೇವೆಗಳು', 'New shop & establishment trade licence issuance and annual renewals.', 'नई दुकान एवं प्रतिष्ठान व्यापार लाइसेंस जारी करना और वार्षिक नवीनीकरण।', 'ಹೊಸ ವ್ಯಾಪಾರ ಪರವಾನಗಿ ವಿತರಣೆ ಮತ್ತು ವಾರ್ಷಿಕ ನವೀಕರಣ.', 20, 60),
(6, 5, 'SANITATION', 'Sanitation and Waste Management', 'स्वच्छता और अपशिष्ट प्रबंधन', 'ನೈರ್ಮಲ್ಯ ಮತ್ತು ತ್ಯಾಜ್ಯ ನಿರ್ವಹಣೆ', 'Bulk waste pickup permits, commercial sanitation clearance, and ward scheduling.', 'थोक कचरा उठाव अनुमति, वाणिज्यिक स्वच्छता और वार्ड शेड्यूलिंग।', 'ದೊಡ್ಡ ಪ್ರಮಾಣದ ತ್ಯಾಜ್ಯ ವಿಲೇವಾರಿ ಅನುಮತಿ ಮತ್ತು ನೈರ್ಮಲ್ಯ ಸೇವೆಗಳು.', 12, 80);

INSERT IGNORE INTO service_documents (service_id, doc_en, doc_hi, doc_kn, is_mandatory, sort_order) VALUES
(1, 'Previous property tax receipt, if applicable', 'पिछली संपत्ति कर रसीद, यदि लागू हो', 'ಹಿಂದಿನ ಆಸ್ತಿ ತೆರಿಗೆ ರಸೀದಿ, ಅನ್ವಯವಾಗಿದ್ದರೆ', 0, 1),
(1, 'Property identification / PID or Khata number details', 'संपत्ति पहचान / पीआईडी या खाता विवरण', 'ಆಸ್ತಿ ಗುರುತಿನ ಸಂಖ್ಯೆ / PID ಅಥವಾ ಖಾತಾ ವಿವರಗಳು', 1, 2),
(1, 'Supporting ownership or sale deed copy, if required', 'स्वामित्व या विक्रय विलेख की प्रति, यदि आवश्यक हो', 'ಮಾಲೀಕತ್ವದ ದಾಖಲೆ ಪ್ರತಿ, ಅಗತ್ಯವಿದ್ದರೆ', 0, 3),
(2, 'Applicable hospital discharge / birth or death summary record', 'अस्पताल जन्म या मृत्यु विवरण अभिलेख', 'ಆಸ್ಪತ್ರೆಯ ಜನನ ಅಥವಾ ಮರಣ ವರದಿ ದಾಖಲೆ', 1, 1),
(2, 'Parent / informant identification and address details', 'माता-पिता / आवेदक पहचान और पता विवरण', 'ಪೋಷಕರು / ಅರ್ಜಿದಾರರ ಗುರುತು ಮತ್ತು ವಿಳಾಸದ ವಿವರಗಳು', 1, 2),
(2, 'Affidavit or supporting declaration for delayed registration, if applicable', 'विलंबित पंजीकरण हेतु घोषणा पत्र, यदि लागू हो', 'ವಿಳಂಬ ನೋಂದಣಿಗಾಗಿ ಘೋಷಣಾ ಪತ್ರ, ಅನ್ವಯವಾಗಿದ್ದರೆ', 0, 3),
(3, 'Written grievance summary or CivicQueue report reference number', 'लिखित शिकायत सारांश या सिविकक्यू संदर्भ संख्या', 'ಲಿಖಿತ ದೂರು ವಿವರ ಅಥವಾ CivicQueue ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ', 1, 1),
(3, 'Supporting site photographs or earlier correspondence, if available', 'सहायक स्थल फोटो या पूर्व पत्राचार, यदि उपलब्ध हो', 'ಸ್ಥಳದ ಛಾಯಾಚಿತ್ರಗಳು ಅಥವಾ ಹಿಂದಿನ ಪತ್ರವ್ಯವಹಾರ, ಲಭ್ಯವಿದ್ದರೆ', 0, 2),
(4, 'Water meter / consumer connection ID and latest bill copy', 'जल मीटर / उपभोक्ता आईडी और नवीनतम बिल प्रति', 'ನೀರಿನ ಮೀಟರ್ / ಗ್ರಾಹಕ ಸಂಖ್ಯೆ ಮತ್ತು ಇತ್ತೀಚಿನ ಬಿಲ್ ಪ್ರತಿ', 1, 1),
(4, 'Premises address proof and tax paid receipt for new connection', 'नए कनेक्शन हेतु परिसर पता प्रमाण और कर रसीद', 'ಹೊಸ ಸಂಪರ್ಕಕ್ಕಾಗಿ ವಿಳಾಸ ಪುರಾವೆ ಮತ್ತು ತೆರಿಗೆ ರಸೀದಿ', 1, 2),
(5, 'Rental agreement or premises ownership document', 'किराया अनुबंध या परिसर स्वामित्व दस्तावेज', 'ಬಾಡಿಗೆ ಒಪ್ಪಂದ ಅಥವಾ ಆಸ್ತಿ ಮಾಲೀಕತ್ವದ ದಾಖಲೆ', 1, 1),
(5, 'Existing trade licence copy (for renewals) and NOC if applicable', 'मौजूदा व्यापार लाइसेंस प्रति (नवीनीकरण हेतु) एवं एनओसी', 'ಹಿಂದಿನ ವ್ಯಾಪಾರ ಪರವಾನಗಿ ಪ್ರತಿ (ನವೀಕರಣಕ್ಕೆ) ಮತ್ತು NOC', 0, 2),
(6, 'Ward / street location details and establishment name', 'वार्ड / गली स्थान विवरण और प्रतिष्ठान का नाम', 'ವಾರ್ಡ್ / ಬೀದಿ ವಿಳಾಸ ಮತ್ತು ಸಂಸ್ಥೆಯ ಹೆಸರು', 1, 1),
(6, 'Bulk generator / event waste schedule request letter, if applicable', 'थोक अपशिष्ट / कार्यक्रम स्वच्छता अनुरोध पत्र, यदि लागू हो', 'ಬೃಹತ್ ತ್ಯಾಜ್ಯ ವಿಲೇವಾರಿ ಮನವಿ ಪತ್ರ, ಅನ್ವಯವಾಗಿದ್ದರೆ', 0, 2);

INSERT IGNORE INTO counters (id, department_id, counter_number, label, status, supports_priority) VALUES
(1, 1, '01', 'Counter 1 - Revenue Desk A', 'active', 1),
(2, 1, '02', 'Counter 2 - Revenue Desk B', 'active', 1),
(3, 2, '03', 'Counter 3 - Birth & Death A', 'active', 1),
(4, 2, '04', 'Counter 4 - Birth & Death B', 'active', 1),
(5, 3, '05', 'Counter 5 - Grievance Cell', 'active', 1),
(6, 4, '06', 'Counter 6 - Water & Billing', 'active', 1),
(7, 5, '07', 'Counter 7 - Trade & Sanitation', 'active', 1);

INSERT IGNORE INTO counter_assignments (counter_id, service_id) VALUES
(1, 1), (2, 1), (3, 2), (4, 2), (5, 3), (6, 4), (7, 5), (7, 6);

INSERT IGNORE INTO office_schedules (id, schedule_date, day_of_week, is_holiday, open_time, close_time, slot_interval_min, max_tokens_per_slot) VALUES
(1, NULL, 1, 0, '10:00:00', '17:30:00', 30, 12),
(2, NULL, 2, 0, '10:00:00', '17:30:00', 30, 12),
(3, NULL, 3, 0, '10:00:00', '17:30:00', 30, 12),
(4, NULL, 4, 0, '10:00:00', '17:30:00', 30, 12),
(5, NULL, 5, 0, '10:00:00', '17:30:00', 30, 12),
(6, NULL, 6, 0, '10:00:00', '14:00:00', 30, 10),
(7, NULL, 0, 1, '00:00:00', '00:00:00', 30, 0);
