import { expect, test } from '@playwright/test'

async function createPreviewProject(page){
  await page.goto('/?preview=1')
  await expect(page.getByRole('heading',{name:'Préparons votre espace Kavelyo'})).toBeVisible()
  await page.getByRole('button',{name:'Continuer'}).click()
  await page.getByLabel('Nom du projet').fill('Recette documentation')
  await page.getByRole('button',{name:'Continuer'}).click()
  await page.getByRole('button',{name:'Créer mon espace projet'}).click()
  await expect(page.getByText('Recette documentation',{exact:true}).first()).toBeVisible()
}

async function openDocumentation(page){
  const mobileMenu=page.getByRole('button',{name:'Ouvrir le menu'})
  if(await mobileMenu.isVisible())await mobileMenu.click()
  await page.getByText('Documentation du projet',{exact:true}).click()
  await expect(page.getByText('Dossier projet',{exact:true})).toBeVisible()
}

test('le dossier documentaire reste fluide et cohérent',async({page},testInfo)=>{
  await createPreviewProject(page)
  const quickAccess=page.getByRole('button',{name:'Ouvrir la documentation'})
  await expect(quickAccess).toBeVisible()
  await quickAccess.click()
  const quickPanel=page.getByRole('dialog',{name:'Documentation'})
  await expect(quickPanel).toBeVisible()
  await expect(quickPanel.getByRole('button',{name:/Base de connaissances/})).toBeVisible()
  await page.mouse.click(2,2)
  await expect(page.getByRole('dialog',{name:'Documentation'})).toHaveCount(0)
  await quickAccess.click()
  await page.getByRole('dialog',{name:'Documentation'}).getByRole('button',{name:/Documentation du projet/}).click()
  await expect(page.getByText('Dossier projet',{exact:true})).toBeVisible()

  await page.getByLabel('Créer une page',{exact:true}).click()
  await page.getByText('Page vierge',{exact:true}).click()
  const title=page.getByRole('textbox',{name:'Titre de la page'})
  await expect(title).toBeVisible()
  await title.fill('Plan de recette')
  await page.getByRole('textbox',{name:'Contenu de la page'}).fill('## Objectif\n\n- [ ] Vérifier les parcours essentiels')
  await expect(page.getByText(/Coédition · \d+ en ligne/).first()).toBeVisible({timeout:10_000})
  await expect(page.getByText('Journal documentaire',{exact:true})).toBeVisible()
  await expect(page.getByText('Page créée',{exact:true})).toBeVisible()

  const pageAccess=page.locator('.documentation-toolbar').getByRole('button',{name:'Accès',exact:true})
  await expect(pageAccess).toBeEnabled()
  await pageAccess.click()
  await expect(page.getByText('Accès à la page',{exact:true})).toBeVisible()
  await page.getByLabel('Visibilité').selectOption('restricted')
  await expect(page.getByText('Accès individuel ajouté',{exact:true})).toHaveCount(0)
  await expect(page.getByText('Responsable ou visibilité modifié',{exact:true})).toBeVisible()
  await pageAccess.click()

  const reviewForm=page.locator('.documentation-review-form')
  await reviewForm.locator('select').selectOption({label:'Chef de projet'})
  await reviewForm.locator('input').fill('Vérifier le contenu avant diffusion.')
  await reviewForm.getByRole('button',{name:'Demander la validation'}).click()
  await expect(page.getByText('Validation demandée',{exact:true})).toBeVisible()
  await page.locator('.documentation-review-list').getByRole('button',{name:'Valider'}).click()
  await expect(page.getByText('Décision de validation enregistrée',{exact:true})).toBeVisible()

  await page.screenshot({path:`/tmp/kavelyo-documentation-${testInfo.project.name}-clair.png`,fullPage:true})

  const downloadPromise=page.waitForEvent('download')
  await page.getByRole('button',{name:'Exporter le dossier documentaire'}).click()
  const download=await downloadPromise
  expect(download.suggestedFilename()).toContain('dossier-documentaire.md')

  await page.getByRole('button',{name:'Activer le mode sombre'}).click()
  await expect(page.locator('html')).toHaveAttribute('data-kavelyo-theme','dark')
  await expect(page.getByText('Journal documentaire',{exact:true})).toBeVisible()
  await page.screenshot({path:`/tmp/kavelyo-documentation-${testInfo.project.name}-sombre.png`,fullPage:true})

  const dimensions=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}))
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.client+2)
  if(testInfo.project.name==='mobile'){
    const box=await page.locator('.documentation-shell').boundingBox()
    expect(box.width).toBeLessThanOrEqual(dimensions.client)
  }else{
    const skipLink=page.locator('.skip-link')
    const restingBox=await skipLink.boundingBox()
    expect(restingBox.width).toBeLessThanOrEqual(1)
    await page.keyboard.press('Tab')
    await skipLink.evaluate(element=>element.focus())
    await expect(skipLink).toBeFocused()
    await expect(skipLink).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/#main-content$/)

    await page.emulateMedia({reducedMotion:'reduce'})
    const transitionDuration=await page.locator('.doc-toolbar-button').first().evaluate(element=>getComputedStyle(element).transitionDuration)
    expect(Number.parseFloat(transitionDuration)||0).toBeLessThanOrEqual(.001)
  }
})
