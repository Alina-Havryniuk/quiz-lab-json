# Quiz Lab JSON

Static Salesforce practice quiz. When you open the app, select a JSON file
containing your question bank. The file is read in your browser and is not
uploaded to the site.

The JSON must contain an array of questions. Each question needs an `id`,
`question`, an `options` array (each option with `mark` and `text`), and a
`correctOption` matching one of the option marks. Optional fields such as
`originalId`, `isWarning`, and `warningText` are also supported.

## GitHub Pages

The repository includes a GitHub Actions workflow that deploys the static files
to GitHub Pages.

1. Push changes to the `main` branch.
2. Open **Settings -> Pages** in the GitHub repository.
3. Under **Build and deployment**, select **GitHub Actions** as the source.
4. Open the **Actions** tab and wait for **Deploy to GitHub Pages** to finish.
5. GitHub Pages will print the public URL in the deployment step and on the
   **Settings -> Pages** page.