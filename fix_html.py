import os

html_path = r"c:\Users\janan\Desktop\Polar watch\index.html"
with open(html_path, 'r', encoding='utf-8') as f:
    lines = f.readlines()

script_pos = -1
for i, line in enumerate(lines):
    if '<script src="js/app.js"></script>' in line:
        script_pos = i
        break

# extract report modal
report_start = -1
report_end = -1
for i, line in enumerate(lines):
    if '<!-- REPORT MODAL -->' in line:
        report_start = i
    # the modal ends exactly 15 lines after
if report_start != -1:
    report_end = report_start + 15
    report_modal_lines = lines[report_start:report_end+1]
else:
    report_modal_lines = []

# insert report modal after alert banner
first_half = lines[:script_pos+1] if script_pos != -1 else lines
alert_pos = -1
for i, line in enumerate(first_half):
    if 'onclick="dismissAlert()"' in line:
        alert_pos = i + 1 # next line is </div>
        break

if alert_pos != -1 and report_modal_lines:
    first_half = first_half[:alert_pos+1] + ["\n"] + report_modal_lines + ["\n"] + first_half[alert_pos+1:]

first_half.append("\n</body>\n</html>\n")

with open(html_path, 'w', encoding='utf-8') as f:
    f.writelines(first_half)

print("Successfully fixed index.html!")
