export function downloadFile(filename, mediaType, content) {
  const url = URL.createObjectURL(new Blob([content], { type: mediaType }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadReview(review) {
  downloadFile('seesound-review-' + review.date + '.json', 'application/json', JSON.stringify(review, null, 2) + '\n');
}
